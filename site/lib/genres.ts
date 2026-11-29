/** The site's fixed genre list. Keys match pipeline/tourdates/genres.py. */
export type GenreKey =
  | "rock" | "indie" | "covers" | "folk" | "blues" | "soul" | "jazz"
  | "country" | "electronic" | "hiphop" | "reggae" | "choir" | "shows";

export type Genre = { key: GenreKey; label: string; short: string; slug: string; about: string };

export const GENRES: Genre[] = [
  { key: "rock", label: "Rock & punk", short: "Rock", slug: "rock-punk",
    about: "Loud guitars: pub rock, punk, garage and heavier bands." },
  { key: "indie", label: "Indie & alternative", short: "Indie", slug: "indie-alternative",
    about: "Original bands and songwriters from the local indie scene, plus touring acts." },
  { key: "covers", label: "Covers & party bands", short: "Covers", slug: "covers-party-bands",
    about: "Songs you know: covers bands, tribute shows, party bands and piano singalongs." },
  { key: "folk", label: "Folk & acoustic", short: "Acoustic", slug: "folk-acoustic",
    about: "Singer-songwriters, acoustic duos, folk clubs and bush bands." },
  { key: "blues", label: "Blues & roots", short: "Blues", slug: "blues-roots",
    about: "Blues, roots and old-school rock 'n' roll." },
  { key: "soul", label: "Soul, funk & R&B", short: "Soul & funk", slug: "soul-funk-rnb",
    about: "Soul singers, funk bands with brass, and R&B." },
  { key: "jazz", label: "Jazz & swing", short: "Jazz", slug: "jazz-swing",
    about: "Jazz duos, big bands, swing and bossa nova." },
  { key: "country", label: "Country", short: "Country", slug: "country",
    about: "Country, western swing and Americana." },
  { key: "electronic", label: "DJs & electronic", short: "DJs", slug: "djs-electronic",
    about: "DJ sets, house, techno and electronic live acts." },
  { key: "hiphop", label: "Hip hop", short: "Hip hop", slug: "hip-hop",
    about: "Hip hop artists and rap, local and touring." },
  { key: "reggae", label: "Reggae, ska & dub", short: "Reggae & ska", slug: "reggae-ska-dub",
    about: "Reggae, ska and dub." },
  { key: "choir", label: "Choirs", short: "Choirs", slug: "choirs",
    about: "Community and Christmas choirs." },
  { key: "shows", label: "Stage shows", short: "Shows", slug: "stage-shows",
    about: "Revues and other stage shows." },
];

const BY_KEY = new Map(GENRES.map((g) => [g.key, g]));
const BY_SLUG = new Map(GENRES.map((g) => [g.slug, g]));

export function genre(key: string): Genre | undefined {
  return BY_KEY.get(key as GenreKey);
}

export function genreBySlug(slug: string): Genre | undefined {
  return BY_SLUG.get(slug);
}

export function isGenreKey(key: string | null): key is GenreKey {
  return key !== null && BY_KEY.has(key as GenreKey);
}
