// What every feed has in common once its games are read: records, streaks, places, doubts.
import type { Feed } from "./teams.ts";
import type { Game, Result, TableRow, TeamData } from "./types.ts";

export const RECENT = 10;
export const TABLE_ROWS = 5;
/** A score missing for longer than this was a postponed game, not a late one. */
export const LATE_DAYS = 4;

/** The calendar day `n` days before `date`. */
export function daysBefore(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
}

/** How a finished game ended, from the score alone. */
export function resultOf(us: number, them: number, extra: string | undefined, otLossIsOwn: boolean): Result {
  if (us > them) return "W";
  if (us === them) return "D";
  return extra && otLossIsOwn ? "OTL" : "L";
}

/** A playoff game has a winner, whatever the clock said: no point for overtime, no draw on penalties. */
export function settle(g: Game): Game {
  if (g.result === "OTL" && g.playoff) return { ...g, result: "L" };
  if (g.result === "D" && g.pens) {
    const [a, b] = g.pens.split("–").map(Number);
    return { ...g, result: a > b ? "W" : "L" };
  }
  return g;
}

/** "W4": how many of the latest results are the same. An overtime loss does not end a losing run. */
export function streakOf(games: Game[]): string {
  const kind = (r: Result | null) => (r === "OTL" ? "L" : r);
  const last = kind(games.at(-1)?.result ?? null);
  if (!last) return "";
  let n = 0;
  while (n < games.length && kind(games[games.length - 1 - n].result) === last) n++;
  return `${last}${n}`;
}

export function ordinal(n: number): string {
  const t = n % 100;
  const suffix = t >= 11 && t <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export type Part = "w" | "otw" | "otl" | "l" | "d";

/** A record in the order given: figures, words, and the key that sighted readers need too. */
export function recordFrom(feed: Pick<Feed, "league">, order: Part[], at: (k: Part) => number) {
  const tie = feed.league === "nwsl" || feed.league === "mls" ? "draw" : "tie";
  const words: Record<Part, string> = {
    w: count(at("w"), "win"),
    otw: count(at("otw"), "overtime win"),
    otl: count(at("otl"), "overtime loss", "overtime losses"),
    l: count(at("l"), "loss", "losses"),
    d: count(at("d"), tie),
  };
  const key: Record<Part, string> = { w: "W", otw: "OTW", otl: "OTL", l: "L", d: tie === "draw" ? "D" : "T" };
  // A tie is rare enough in American football to leave out until there is one.
  const shown = order.filter((k) => !(k === "d" && feed.league === "nfl" && at("d") === 0));
  return {
    record: shown.map(at).join("–"),
    recordText: shown.map((k) => words[k]).join(", "),
    recordKey: shown.map((k) => key[k]).join("–"),
    gamesPlayed: shown.reduce((n, k) => n + at(k), 0),
  };
}

/** Five rows of the table with Seattle's among them. */
export function around(rows: TableRow[]): TableRow[] {
  const at = rows.findIndex((r) => r.us);
  const from = Math.max(0, Math.min(at - 2, rows.length - TABLE_ROWS));
  return rows.slice(from, from + TABLE_ROWS);
}

const NAME = /^[\p{L}\d][\p{L}\d .,'’&()/–-]{1,39}$/u;
const SLIP = /^(null|undefined|nan|infinity|tbd|tba)$/i;
/** The most that one side has any business scoring. */
const MOST: Record<Feed["league"], number> = {
  nfl: 80,
  cfb: 110,
  mlb: 40,
  nhl: 20,
  pwhl: 20,
  mls: 15,
  nwsl: 15,
  wnba: 180,
  cbb: 180,
};

const nameIsOdd = (n: string) => !NAME.test(n) || SLIP.test(n);

/** The next opponent may be a bracket slot: say that it is not known rather than doubt the feed. */
export function nextOrOpen(next: Game | null): Game | null {
  return next && nameIsOdd(next.opponent) ? { ...next, opponent: "an opponent to be decided" } : next;
}

/** Reasons not to believe new data, given what was on the page before. Empty means it holds up. */
export function doubts(feed: Feed, next: TeamData, before: TeamData | null): string[] {
  const out: string[] = [];
  // Anyone can edit a wiki: a long or odd name is more likely mischief than a team.
  const names = [...next.recent.map((g) => g.opponent), ...(next.table?.rows.map((r) => r.team) ?? [])];
  if (names.some(nameIsOdd)) out.push("a team name that does not look like one");
  const most = MOST[feed.league];
  if (next.recent.some((g) => (g.us ?? 0) > most || (g.them ?? 0) > most)) out.push("a score out of range");
  if (next.recent.some((g) => g.extra && !/^(\d?OT|SO|\d{1,2})$/.test(g.extra)))
    out.push("an odd overtime note");
  const values = next.table?.rows.map((r) => r.value) ?? [];
  if (values.some((v) => !/^([–—-]|\d{0,3}(\.\d{1,3})?½?)$/.test(v)))
    out.push("an odd figure in the standings");
  const { gamesPlayed } = next.standing;
  if (gamesPlayed < 1 || gamesPlayed > 200) out.push(`${gamesPlayed} games played`);
  if (before) {
    const was = before.standing.gamesPlayed;
    if (next.season < before.season) out.push(`season went back from ${before.season} to ${next.season}`);
    // One game back can be a correction. More is an edit to distrust.
    if (next.season === before.season && gamesPlayed < was - 1)
      out.push(`games played fell from ${was} to ${gamesPlayed}`);
  }
  return out;
}
