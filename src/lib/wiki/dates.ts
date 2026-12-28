// Dates and kickoff times as the season pages write them, turned into Pacific time.

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** The two calendar years a season can touch: [2026, 2026] or [2026, 2027]. */
export type Years = readonly [number, number];

/** "2026" → [2026, 2026]; "2026–27" → [2026, 2027]. */
export function seasonYears(label: string): Years {
  const m = /^(\d{4})(?:[–-](\d{2}))?$/.exec(label);
  if (!m) throw new Error(`not a season: ${label}`);
  const from = Number(m[1]);
  return m[2] ? [from, from + 1] : [from, from];
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * "December 25", "December 25, 2026", "January 9/10" (the first day) or "2026-03-15" as
 * YYYY-MM-DD, or null. A date with no year takes the season's: from July on the first year,
 * before July the second.
 */
export function parseDate(text: string, years: Years): string | null {
  text = text.replace(/\s*\((?:Game )?[12]\)$/i, ""); // Either half of a doubleheader.
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (iso) return isReal(+iso[1], +iso[2], +iso[3]) ? text : null;
  const m = /^(?:[A-Z][a-z]+day,? )?([A-Z][a-z]+)\.? (\d{1,2})(?:\/\d{1,2})?(?:, (\d{4}))?$/.exec(text);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
  if (!month) return null;
  const year = m[3] ? Number(m[3]) : month >= 7 ? years[0] : years[1];
  const day = Number(m[2]);
  return isReal(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
}

function isReal(y: number, m: number, d: number): boolean {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Hours to add to a US local time to get Pacific time. */
const ZONES: Record<string, number> = { P: 0, M: -1, C: -2, E: -3 };

/**
 * "5:15 p.m.", "7:00 pm PST" or "7:00 p.m. CDT (UTC-5)" as Pacific "h:mm AM/PM", or undefined
 * when there is no time yet or the zone is unknown. `zone` is the page's own zone when a time
 * carries none. Undefined too when the shift would cross midnight, since the date would be wrong.
 */
export function parseTime(text: string, zone?: "P"): string | undefined {
  const m = /^(\d{1,2}):(\d{2})\s*([ap])\.?m\.?(?:\s*([PMCE])(?:[SD])?T\b)?/i.exec(text.trim());
  if (!m) return undefined;
  const z = m[4]?.toUpperCase() ?? zone;
  if (!z) return undefined;
  const hour = (Number(m[1]) % 12) + (m[3].toLowerCase() === "p" ? 12 : 0) + ZONES[z];
  if (hour < 0) return undefined;
  return `${hour % 12 || 12}:${m[2]} ${hour < 12 ? "AM" : "PM"}`;
}

/** Today's date in Seattle. */
export function pacificDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
