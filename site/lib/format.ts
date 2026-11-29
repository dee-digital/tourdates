export const SITE_URL = (process.env.SITE_URL || "https://tourdates.info").replace(/\/$/, "");
export const TZ = "Australia/Sydney";
export const REGION_NAME = "Northern Beaches";

function parts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** "Fri 11 Dec" */
export function shortDate(iso: string | null): string {
  if (!iso) return "Date to be confirmed";
  return parts(iso)
    .toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    .replace(",", "");
}

/** "Friday 11 December 2026" */
export function longDate(iso: string | null): string {
  if (!iso) return "Date to be confirmed";
  return parts(iso)
    .toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .replace(",", "");
}

export function weekdayName(iso: string): string {
  return parts(iso).toLocaleDateString("en-AU", { weekday: "long", timeZone: "UTC" });
}

/** "19:30:00" -> "7:30pm" */
export function clock(t: string | null): string {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")}${suffix}` : `${h12}${suffix}`;
}

export function timeRange(start: string | null, end: string | null): string {
  if (!start) return "";
  return end ? `${clock(start)}–${clock(end)}` : `From ${clock(start)}`;
}

/** Sydney's UTC offset on a date, e.g. "+11:00" in summer, "+10:00" in winter. */
export function sydneyOffset(iso: string): string {
  const name = new Intl.DateTimeFormat("en-AU", { timeZone: TZ, timeZoneName: "longOffset" })
    .formatToParts(parts(iso))
    .find((p) => p.type === "timeZoneName")?.value;
  const m = name?.match(/GMT([+-]\d{2}:\d{2})/);
  return m ? m[1] : "+10:00";
}

export function isoDateTime(date: string, time: string | null): string {
  return time ? `${date}T${time.slice(0, 5)}:00${sydneyOffset(date)}` : date;
}

export function todaySydney(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

export function entryLabel(g: { is_free: boolean | null; entry_text: string | null }): string {
  if (g.is_free) return "Free";
  return g.entry_text || "";
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
