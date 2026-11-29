"""Tests built from the real mess found on Northern Beaches venue pages (Nov 2026)."""
from datetime import date, time

from tourdates.extract.jsonld import extract_jsonld
from tourdates.models import RawGig
from tourdates.normalise import name_key, normalise_handle, parse_date, parse_price, parse_times
from tourdates.resolve import KnownArtist, match_artist
from tourdates.validate import clean, decide, mark_stale_page

TODAY = date(2026, 11, 29)


# ---- dates -------------------------------------------------------------------

def test_felons_date_without_year_rolls_forward():
    assert parse_date("Fri 11 Dec", TODAY).value == date(2026, 12, 11)
    assert parse_date("3 Dec", TODAY).value == date(2026, 12, 3)


def test_january_listing_means_next_year():
    d = parse_date("Sat 9 Jan", TODAY)
    assert d.value == date(2027, 1, 9) and not d.flags


def test_7th_day_sun_30_jan_is_flagged():
    # 30 Jan 2027 is a Saturday; 30 Jan 2028 is a Sunday but too far out to assume
    d = parse_date("Sun 30 Jan", TODAY)
    assert "weekday_mismatch" in d.flags


def test_hotel_steyne_wrong_weekday_with_year():
    d = parse_date("Tuesday 1 January 2027", TODAY)
    assert d.value == date(2027, 1, 1) and "weekday_mismatch" in d.flags


def test_correct_weekday_with_year_is_clean():
    d = parse_date("Thursday 3 December 2026", TODAY)
    assert d.value == date(2026, 12, 3) and not d.flags


def test_iso_and_australian_numeric_dates():
    assert parse_date("2026-12-31", TODAY).value == date(2026, 12, 31)
    assert parse_date("5/3/2027", TODAY).value == date(2027, 3, 5)  # 5 March, not 3 May


def test_month_first_format():
    assert parse_date("December 12", TODAY).value == date(2026, 12, 12)


def test_gig_from_last_week_stays_in_this_year():
    assert parse_date("Sat 28 Nov", TODAY).value == date(2026, 11, 28)


# ---- times -------------------------------------------------------------------

def test_time_ranges():
    t = parse_times("1:30pm–4:30pm")
    assert (t.start, t.end) == (time(13, 30), time(16, 30))
    t = parse_times("7-9pm")
    assert (t.start, t.end) == (time(19, 0), time(21, 0))
    t = parse_times("8pm–2am")
    assert (t.start, t.end) == (time(20, 0), time(2, 0)) and not t.flags


def test_doors_and_from():
    t = parse_times("11:30pm (doors 7pm)")
    assert t.start == time(23, 30) and t.doors == time(19, 0)
    assert parse_times("From 7pm").start == time(19, 0)


def test_buckettys_630am_is_odd():
    assert "odd_time" in parse_times("6:30am-10pm").flags


# ---- prices ------------------------------------------------------------------

def test_prices():
    assert parse_price("Free").is_free is True
    p = parse_price("$32 + booking fee, $28 members")
    assert p.price_min == 28 and p.is_free is False
    assert parse_price("Ticketed (Moshtix)").price_min is None


# ---- names -------------------------------------------------------------------

def test_name_keys():
    assert name_key("The Q.C. Collective") == name_key("QC Collective") == "qc collective"
    assert name_key("Selene & The Strange") == "selene and the strange"
    assert name_key("Slum Village [US]") == "slum village"
    assert name_key("Ultra Naté") == "ultra nate"


def test_handles():
    assert normalise_handle("@EdgecliffBand") == "edgecliffband"
    assert normalise_handle("https://www.instagram.com/bluevelvetjazz/?hl=en") == "bluevelvetjazz"


KNOWN = [
    KnownArtist(1, "QC Collective", "qc collective", None),
    KnownArtist(2, "Edgecliff", "edgecliff", "edgecliffband"),
    KnownArtist(3, "Walrus", "walrus", "walrusband_syd"),
]


def test_qc_collective_matches_across_venues():
    assert match_artist("The Q.C. Collective", None, KNOWN).id == 1


def test_instagram_handle_wins_over_name():
    assert match_artist("Edgecliff (band)", "@edgecliffband", KNOWN).id == 2


def test_same_name_different_handle_is_a_different_act():
    assert match_artist("Walrus", "walrus_dj", KNOWN) is None


def test_near_miss_short_names_are_not_merged():
    assert match_artist("Walrush", None, KNOWN) is None


# ---- confidence ----------------------------------------------------------------

def _gig(**kw):
    base = dict(date_text="Fri 11 Dec", title="Edgecliff single release party",
                artists=["Edgecliff", "The Sweet Heaps"], time_text="7pm")
    base.update(kw)
    return clean(RawGig(**base), TODAY)


def test_venue_page_verified_gig_publishes():
    d = decide(_gig(), source_trust=0.7, corroborating_sources=0, verified=True)
    assert d.publish_state == "published"


def test_unverified_single_source_is_tbc():
    d = decide(_gig(), source_trust=0.7, corroborating_sources=0, verified=None)
    assert d.publish_state == "tbc"


def test_second_pass_disagreeing_holds_the_gig():
    d = decide(_gig(), source_trust=0.7, corroborating_sources=0, verified=False)
    assert d.publish_state == "held"


def test_weekday_mismatch_is_held_even_when_verified():
    d = decide(_gig(date_text="Sun 30 Jan"), source_trust=0.7, corroborating_sources=0, verified=True)
    assert d.publish_state == "held"


def test_two_sources_agreeing_publish_without_ai_check():
    d = decide(_gig(), source_trust=0.65, corroborating_sources=1, verified=None)
    assert d.publish_state == "published"


def test_odd_time_drops_to_tbc():
    d = decide(_gig(time_text="6:30am"), source_trust=0.7, corroborating_sources=0, verified=True)
    assert d.publish_state == "tbc"


def test_generic_act_is_not_published():
    d = decide(_gig(artists=["Evergreen Xmas bands"]), source_trust=0.7, corroborating_sources=0, verified=True)
    assert d.publish_state != "published"


def test_bombies_stale_page_is_held():
    gigs = [clean(RawGig(date_text="2025-05-24", title="Old gig", artists=["Someone"]), TODAY),
            clean(RawGig(date_text="2025-06-07", title="Older gig", artists=["Someone Else"]), TODAY)]
    mark_stale_page(gigs, TODAY)
    for g in gigs:
        assert decide(g, source_trust=0.7, corroborating_sources=0, verified=True).publish_state == "held"


# ---- structured data -------------------------------------------------------------

def test_jsonld_events_are_read_without_ai():
    html = """<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
      {"@type":"MusicEvent","name":"Lisa Hunt – Forever Soul","startDate":"2027-03-05T20:30:00+11:00",
       "performer":{"@type":"MusicGroup","name":"Lisa Hunt"},
       "offers":{"@type":"Offer","price":"32","url":"https://deewhyrsl.com.au/tickets/lisa-hunt"}}]}
    </script>"""
    gigs = extract_jsonld(html, "https://deewhyrsl.com.au/whats-on/")
    assert len(gigs) == 1
    g = clean(gigs[0], TODAY)
    assert g.event_date == date(2027, 3, 5) and g.start == time(20, 30) and g.price_min == 32
    assert g.structured and g.artists == ["Lisa Hunt"]


def test_slugs():
    from tourdates.normalise import slugify
    assert slugify("The Q.C. Collective") == "the-qc-collective"
    assert slugify("Bucketty's Brewing Co") == "buckettys-brewing-co"
    assert slugify("Selene & The Strange") == "selene-and-the-strange"


def test_source_kinds():
    from tourdates.seed import source_kind
    assert source_kind("https://deewhyrsl.com.au/whats-on/") == "venue_page"
    assert source_kind("https://www.trybooking.com/eventlist/futureproof") == "ticketing"
    assert source_kind("https://songkick.com/venues/119219-avalon-beach-rsl-club") == "aggregator"


def test_genre_keywords():
    from tourdates.genres import keys_from_text, load_researched, GENRES
    assert keys_from_text("Northern Beaches band playing cool jazz and bossa nova") == ["jazz"]
    assert keys_from_text("Funk and soul covers band with brass") == ["covers", "soul"]
    assert keys_from_text("Blues and vintage rock 'n' roll") == ["blues"]
    assert keys_from_text("Sydney femme-punk outfit") == ["rock"]
    assert keys_from_text("Six hours of house music") == ["electronic"]
    assert keys_from_text("Neil Diamond tribute show") == ["covers"]
    assert keys_from_text("") == []
    researched = load_researched()
    assert len(researched) >= 109
    assert all(keys and set(keys) <= set(GENRES) for keys in researched.values())


def test_regions_file():
    import json
    from tourdates.config import db_dir
    regions = json.loads((db_dir() / "seed" / "regions.json").read_text())
    slugs = [r["slug"] for r in regions]
    assert len(slugs) == len(set(slugs))
    for r in regions:
        assert r["status"] in ("live", "building", "hidden")
        assert r["city_slug"] and r["name"] and r["slug"]
        assert (db_dir() / "seed" / "regions" / r["slug"] / "venues.csv").exists(), r["slug"]
        keys = [z["key"] for z in r["zones"]]
        assert len(keys) == len(set(keys))
        suburbs = [s.lower() for z in r["zones"] for s in z["suburbs"]]
        assert len(suburbs) == len(set(suburbs)), f"{r['slug']}: a suburb is in two zones"
