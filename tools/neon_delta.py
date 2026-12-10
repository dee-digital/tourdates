"""Build idempotent SQL to copy new venues/sources/artists/gigs from the local DB to Neon,
keyed by slugs/urls (never ids), with ON CONFLICT DO NOTHING.

Usage: python3 tools/neon_delta.py neon_slugs.json   -> writes /tmp/delta.json (a list of SQL statements)
neon_slugs.json = {"events": "slug,slug,...", "venues": "...", "artists": "...", "details": "...", "artist_hashes": "..."}
as returned by:
  SELECT string_agg(slug, ',') AS events, (SELECT string_agg(slug, ',') FROM venues) AS venues,
         (SELECT string_agg(slug, ',') FROM artists) AS artists,
         (SELECT string_agg(slug || '=' || left(md5(concat_ws('|', coalesce(start_time::text,''), coalesce(end_time::text,''),
                 coalesce(doors_time::text,''), coalesce(entry_text,''), coalesce(price_min::text,''), coalesce(is_free::text,''),
                 coalesce(ticket_url,''))), 10), ',') FROM events
           WHERE event_date IS NULL OR event_date >= (now() AT TIME ZONE 'Australia/Sydney')::date) AS details,
         (SELECT string_agg(slug || '=' || left(md5(coalesce(bio,'') || '|' || coalesce(bio_source,'') || '|' || coalesce(bio_basis,'')), 10)
                 || '=' || array_to_string(genre_keys, '+'), ',') FROM artists) AS artist_hashes
  FROM events
"details" and "artist_hashes" are optional: with them, the resyncs below only carry rows that differ from
Neon, which keeps the statements small enough to paste into run_sql_transaction.

Gigs already in Neon are matched by slug (lead act, venue, date), which doesn't change when a time or
price is corrected, so corrections and ticket links found later reach Neon through the details resync.
"""
import json, sys
import psycopg
from psycopg.rows import dict_row

known = json.load(open(sys.argv[1]))
kv, ka, ke = set(known["venues"].split(",")), set(known["artists"].split(",")), set(known["events"].split(","))
def pairs(key):
    """slug=hash[=extra] list from the optional Neon snapshot -> {slug: 'hash[=extra]'}, or None if absent."""
    if not known.get(key): return None
    return dict(item.split("=", 1) for item in known[key].split(","))
neon_details, neon_artists = pairs("details"), pairs("artist_hashes")
DETAILS_MD5 = """left(md5(concat_ws('|', coalesce(e.start_time::text,''), coalesce(e.end_time::text,''),
    coalesce(e.doors_time::text,''), coalesce(e.entry_text,''), coalesce(e.price_min::text,''),
    coalesce(e.is_free::text,''), coalesce(e.ticket_url,''))), 10)"""
ARTIST_MD5 = """left(md5(coalesce(bio,'') || '|' || coalesce(bio_source,'') || '|' || coalesce(bio_basis,'')), 10)
    || '=' || array_to_string(genre_keys, '+')"""
c = psycopg.connect("postgresql://tourdates:tourdates@localhost:5432/tourdates", row_factory=dict_row)

def q(v):
    if v is None: return "NULL"
    if isinstance(v, bool): return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)): return str(v)
    if isinstance(v, list): return "ARRAY[" + ",".join(q(x) for x in v) + "]::text[]" if v else "'{}'::text[]"
    return "'" + str(v).replace("'", "''") + "'"

V = lambda slug: f"(SELECT id FROM venues WHERE slug={q(slug)})"
out = []
# Region settings (db/seed/regions.json) always overwrite Neon's, so a region goes live by changing its status there.
for r in c.execute("SELECT * FROM regions ORDER BY sort, id").fetchall():
    cols = ["slug", "name", "city", "city_slug", "state", "timezone", "status", "sort", "tagline", "phrase", "nickname", "intro", "place"]
    vals = ",".join(q(r[k]) for k in cols) + "," + q(json.dumps(r["zones"])) + "::jsonb"
    out.append(f"INSERT INTO regions ({','.join(cols)},zones) VALUES ({vals}) ON CONFLICT (slug) DO UPDATE SET "
               + ",".join(f"{k}=EXCLUDED.{k}" for k in cols[1:] + ["zones"]))
R = lambda slug: f"(SELECT id FROM regions WHERE slug={q(slug)})"
rows = c.execute("SELECT v.*, r.slug AS rslug FROM venues v LEFT JOIN regions r ON r.id = v.region_id ORDER BY v.id").fetchall()
new_v = [r for r in rows if r["slug"] not in kv]
if new_v:
    out.append("INSERT INTO venues (slug,name,suburb,region_id,address,postcode,lat,lng,website,instagram,notes) VALUES "
        + ",".join(f"({q(r['slug'])},{q(r['name'])},{q(r['suburb'])},{R(r['rslug'])},{q(r['address'])},{q(r['postcode'])},"
                   f"{r['lat'] if r['lat'] is not None else 'NULL'},{r['lng'] if r['lng'] is not None else 'NULL'},"
                   f"{q(r['website'])},{q(r['instagram'])},{q(r['notes'])})"
                   for r in new_v) + " ON CONFLICT (slug) DO NOTHING")
# Addresses and coordinates are research that can be corrected, so resync them every run.
loc = [r for r in rows if r["address"]]
if loc:
    out.append("UPDATE venues v SET suburb=x.suburb, address=x.address, postcode=x.postcode, lat=x.lat, lng=x.lng FROM (VALUES "
        + ",".join(f"({q(r['slug'])},{q(r['suburb'])},{q(r['address'])},{q(r['postcode'])},"
                   f"{r['lat'] if r['lat'] is not None else 'NULL'}::double precision,"
                   f"{r['lng'] if r['lng'] is not None else 'NULL'}::double precision)" for r in loc)
        + ") AS x(slug,suburb,address,postcode,lat,lng) WHERE v.slug = x.slug AND "
          "(v.address IS DISTINCT FROM x.address OR v.lat IS DISTINCT FROM x.lat OR v.suburb IS DISTINCT FROM x.suburb "
          "OR v.postcode IS DISTINCT FROM x.postcode)")
src = c.execute("SELECT s.*, v.slug AS vslug FROM sources s LEFT JOIN venues v ON v.id=s.venue_id ORDER BY s.id").fetchall()
out.append("INSERT INTO sources (venue_id,kind,url,fetch_method,trust) VALUES " + ",".join(
    f"({V(s['vslug'])},{q(s['kind'])},{q(s['url'])},{q(s['fetch_method'])},{s['trust']})" for s in src)
    + " ON CONFLICT (kind,url) DO NOTHING")
ev = c.execute("SELECT e.*, v.slug AS vslug FROM events e JOIN venues v ON v.id=e.venue_id WHERE e.slug <> ALL(%s) ORDER BY e.id",
               (list(ke),)).fetchall()
eids = [e["id"] for e in ev]
arts = c.execute("""SELECT DISTINCT a.* FROM artists a JOIN event_artists ea ON ea.artist_id=a.id
                    WHERE ea.event_id = ANY(%s)""", (eids,)).fetchall()
new_a = [a for a in arts if a["slug"] not in ka]
if new_a:
    out.append("INSERT INTO artists (slug,name,name_key,instagram,bio,genre_keys) VALUES " + ",".join(
        f"({q(a['slug'])},{q(a['name'])},{q(a['name_key'])},{q(a['instagram'])},{q(a['bio'])},"
        f"{q('{' + ','.join(a['genre_keys'] or []) + '}')}::text[])" for a in new_a)
        + " ON CONFLICT DO NOTHING")
if ev:
    vals = []
    for e in ev:
        fp_tail = e["fingerprint"].split(":", 1)[1]
        vals.append(f"({q(e['slug'])},{V(e['vslug'])},{V(e['vslug'])}::text || {q(':' + fp_tail)},{q(e['title'])},"
                    f"{q(str(e['event_date']) if e['event_date'] else None)}::date,{q(str(e['start_time']) if e['start_time'] else None)}::time,"
                    f"{q(str(e['end_time']) if e['end_time'] else None)}::time,{q(str(e['doors_time']) if e['doors_time'] else None)}::time,"
                    f"{q(e['entry_text'])},{q(float(e['price_min']) if e['price_min'] is not None else None)}::numeric,"
                    f"{q(e['is_free'])}::boolean,{q(e['ticket_url'])},{q(e['description'])},{e['confidence']},{q(e['confidence_reasons'])},{q(e['publish_state'])})")
    out.append("INSERT INTO events (slug,venue_id,fingerprint,title,event_date,start_time,end_time,doors_time,entry_text,price_min,is_free,ticket_url,description,confidence,confidence_reasons,publish_state) VALUES "
               + ",".join(vals) + " ON CONFLICT (slug) DO NOTHING")
    ea = c.execute("""SELECT e.slug AS es, a.slug AS asl, ea.billing_order FROM event_artists ea JOIN events e ON e.id=ea.event_id
                      JOIN artists a ON a.id=ea.artist_id WHERE ea.event_id = ANY(%s)""", (eids,)).fetchall()
    if ea:
        out.append("INSERT INTO event_artists (event_id,artist_id,billing_order) SELECT e.id, a.id, x.o FROM (VALUES "
                   + ",".join(f"({q(r['es'])},{q(r['asl'])},{r['billing_order']})" for r in ea)
                   + ") AS x(es,asl,o) JOIN events e ON e.slug=x.es JOIN artists a ON a.slug=x.asl ON CONFLICT DO NOTHING")
    si = c.execute("""SELECT e.slug AS es, s.kind, s.url, si.url AS su, si.verified FROM sightings si JOIN events e ON e.id=si.event_id
                      JOIN sources s ON s.id=si.source_id WHERE si.event_id = ANY(%s)""", (eids,)).fetchall()
    out.append("INSERT INTO sightings (event_id,source_id,url,raw,verified) SELECT e.id, s.id, COALESCE(x.su, s.url), '{\"seed\":true}'::jsonb, x.v FROM (VALUES "
               + ",".join(f"({q(r['es'])},{q(r['kind'])},{q(r['url'])},{q(r['su'])},{q(r['verified'])})" for r in si)
               + ") AS x(es,k,u,su,v) JOIN events e ON e.slug=x.es JOIN sources s ON s.kind=x.k AND s.url=x.u")
    out.append("UPDATE venues SET last_gig_seen_at = now() WHERE slug IN (" + ",".join(sorted({q(e['vslug']) for e in ev})) + ")")
# Gigs already in Neon: times, prices and ticket links found on a later read (e.g. by following a gig through
# to its ticket page) overwrite Neon's; a value the local row doesn't have never blanks Neon's.
det = c.execute(f"""SELECT e.slug, e.start_time, e.end_time, e.doors_time, e.entry_text, e.price_min, e.is_free,
                           e.ticket_url, {DETAILS_MD5} AS h FROM events e
                    WHERE e.slug = ANY(%s) AND (e.event_date IS NULL OR e.event_date >= (now() AT TIME ZONE 'Australia/Sydney')::date)
                    ORDER BY e.slug""", (list(ke),)).fetchall()
det = [d for d in det if neon_details is None or neon_details.get(d["slug"]) != d["h"]]
det = [d for d in det if any(d[k] is not None for k in ("start_time","end_time","doors_time","entry_text","price_min","is_free","ticket_url"))]
if det:
    T = lambda v: q(str(v) if v is not None else None)
    out.append("UPDATE events e SET start_time=COALESCE(x.st,e.start_time), end_time=COALESCE(x.et,e.end_time), "
        "doors_time=COALESCE(x.dt,e.doors_time), entry_text=COALESCE(x.en,e.entry_text), price_min=COALESCE(x.pm,e.price_min), "
        "is_free=COALESCE(x.fr,e.is_free), ticket_url=COALESCE(x.tu,e.ticket_url), updated_at=now() FROM (VALUES "
        + ",".join(f"({q(d['slug'])},{T(d['start_time'])}::time,{T(d['end_time'])}::time,{T(d['doors_time'])}::time,"
                   f"{q(d['entry_text'])},{q(float(d['price_min']) if d['price_min'] is not None else None)}::numeric,"
                   f"{q(d['is_free'])}::boolean,{q(d['ticket_url'])})" for d in det)
        + ") AS x(slug,st,et,dt,en,pm,fr,tu) WHERE e.slug = x.slug")
# New acts added to gigs Neon already has (e.g. supports announced later): the artist and the link.
late = c.execute("""SELECT e.slug AS es, a.*, ea.billing_order FROM events e JOIN event_artists ea ON ea.event_id=e.id
                    JOIN artists a ON a.id=ea.artist_id WHERE e.slug = ANY(%s) AND a.slug <> ALL(%s)
                    ORDER BY e.slug, ea.billing_order""", (list(ke), list(ka))).fetchall()
late_a = {r["slug"]: r for r in late if r["slug"] not in {a["slug"] for a in new_a}}
if late_a:
    out.append("INSERT INTO artists (slug,name,name_key,instagram,bio,genre_keys) VALUES " + ",".join(
        f"({q(a['slug'])},{q(a['name'])},{q(a['name_key'])},{q(a['instagram'])},{q(a['bio'])},"
        f"{q('{' + ','.join(a['genre_keys'] or []) + '}')}::text[])" for a in late_a.values()) + " ON CONFLICT DO NOTHING")
if late:
    out.append("INSERT INTO event_artists (event_id,artist_id,billing_order) SELECT e.id, a.id, x.o FROM (VALUES "
               + ",".join(f"({q(r['es'])},{q(r['slug'])},{r['billing_order']})" for r in late)
               + ") AS x(es,asl,o) JOIN events e ON e.slug=x.es JOIN artists a ON a.slug=x.asl ON CONFLICT DO NOTHING")
# Genres and bios: with the optional Neon snapshot, only artists whose bio or genres differ (or are new).
changed_artists = None
if neon_artists is not None:
    changed_artists = {r["slug"] for r in c.execute(f"SELECT slug, {ARTIST_MD5} AS h FROM artists").fetchall()
                       if neon_artists.get(r["slug"]) != r["h"]}
all_genres = c.execute("SELECT slug, genre_keys FROM artists WHERE genre_keys <> '{}' ORDER BY slug").fetchall()
if changed_artists is not None: all_genres = [r for r in all_genres if r["slug"] in changed_artists]
if all_genres:
    out.append("UPDATE artists a SET genre_keys = v.k::text[] FROM (VALUES " + ",".join(
        f"({q(r['slug'])},{q('{' + ','.join(r['genre_keys']) + '}')})" for r in all_genres)
        + ") AS v(slug, k) WHERE a.slug = v.slug AND a.genre_keys IS DISTINCT FROM v.k::text[]")
# Bios are resynced the same way as genres: they are regenerated locally every run
# by `tourdates bios`, so Neon takes whatever the local DB now holds.
all_bios = c.execute("SELECT slug, bio, bio_source, bio_basis FROM artists WHERE bio IS NOT NULL ORDER BY slug").fetchall()
if changed_artists is not None: all_bios = [r for r in all_bios if r["slug"] in changed_artists]
if all_bios:
    out.append("UPDATE artists a SET bio=v.bio, bio_source=v.src, bio_basis=v.b FROM (VALUES " + ",".join(
        f"({q(r['slug'])},{q(r['bio'])},{q(r['bio_source'])},{q(r['bio_basis'])})" for r in all_bios)
        + ") AS v(slug, bio, src, b) WHERE a.slug = v.slug AND (a.bio, a.bio_source, a.bio_basis)"
          " IS DISTINCT FROM (v.bio, v.src, v.b)")

json.dump(out, open("/tmp/delta.json", "w"))
print(len(new_v), "venues,", len(new_a), "artists,", len(ev), "events,", sum(len(s) for s in out), "chars")
for e in ev: print(" ", e["slug"], e["publish_state"], e["confidence"])
