// One feed, from Wikipedia's pages to the TeamData that the site shows. Anything that does not
// add up throws, and the refresh then keeps the last good data (scripts/update.ts).
import type { Feed } from "../teams.ts";
import type { Game, Result, Source, Standing, TableRow, TeamData } from "../types.ts";
import type { PageRevision, WikiClient } from "./client.ts";
import { pacificDate, seasonYears, type Years } from "./dates.ts";
import { parseStandings, type StandingRow } from "./standings.ts";
import { plain, sections, templates } from "./text.ts";

const RECENT = 10;
const TABLE_ROWS = 5;
/** A playoff round is not listed until the one before it ends, so a season is over only after this long. */
const QUIET_DAYS = 14;
/** A score missing for longer than this was a postponed game, not a late one. */
const LATE_DAYS = 4;

/** Season labels to try, newest first. A season with no finished game gives way to the one before. */
export function seasonLabels(feed: Feed, now: Date): string[] {
  const y = Number(pacificDate(now).slice(0, 4));
  const split = (a: number) => `${a}–${String((a + 1) % 100).padStart(2, "0")}`;
  const year = [y + 1, y, y - 1].map(String);
  if (feed.seasons === "year") return year;
  if (feed.seasons === "split") return [split(y), split(y - 1)];
  return [year[0], split(y), year[1], split(y - 1), year[2]];
}

function yearsOf(feed: Feed, label: string): Years {
  const [a, b] = seasonYears(label);
  return feed.crossesNewYear ? [a, a + 1] : [a, b];
}

/** Every game under the feed's headings, in date order. Preseason never counts. */
export function readLog(feed: Feed, content: string, label: string): Game[] {
  const all = sections(content);
  const games: Game[] = [];
  let taken = 0; // Index of the last section inside one already read.
  let practice = 0; // The level of the preseason heading we are inside, if any.
  all.forEach((s, i) => {
    if (practice && s.level <= practice) practice = 0;
    if (/^(pre-?season|spring training|exhibition)/i.test(s.heading)) practice ||= s.level;
    if (practice || i < taken || !feed.logUnder.test(s.heading)) return;
    taken = i + 1;
    while (taken < all.length && all[taken].level > s.level) taken++;
    games.push(...feed.log(s.body, yearsOf(feed, label)));
  });
  return games.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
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

/** The calendar day `n` days before `date`. */
function daysBefore(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const num = (s: string | undefined) => (s !== undefined && /^\d+$/.test(s) ? Number(s) : 0);

/** The record in the order that the league's own table gives it. */
export function recordOf(feed: Feed, cells: Record<string, string>) {
  // College standings: the overall record is the second set of columns.
  const pre = feed.group === "Big Ten" ? "all" : "";
  const at = (k: string) => num(cells[pre + k]);
  const drawWord = feed.league === "nwsl" ? "draw" : "tie";
  const words: Record<string, string> = {
    w: count(at("w"), "win"),
    otw: count(at("otw"), "overtime win"),
    otl: count(at("otl"), "overtime loss", "overtime losses"),
    l: count(at("l"), "loss", "losses"),
    d: count(at("d"), drawWord),
  };
  const shown = Object.keys(cells)
    .filter((k) => k.startsWith(pre) && k.slice(pre.length) in words)
    .map((k) => k.slice(pre.length))
    // A tie is rare enough in American football to leave out until there is one.
    .filter((k) => !(k === "d" && feed.league === "nfl" && at("d") === 0));
  return {
    record: shown.map(at).join("–"),
    recordText: shown.map((k) => words[k]).join(", "),
    gamesPlayed: shown.reduce((n, k) => n + at(k), 0),
  };
}

function standingOf(feed: Feed, rows: StandingRow[], us: StandingRow): Standing {
  let place = ordinal(us.pos);
  if (feed.group === "Big Ten") {
    // Conference ties share a place, whatever order the table lists them in.
    const pct = (r: StandingRow) => num(r.cells.w) / Math.max(1, num(r.cells.w) + num(r.cells.l));
    const above = rows.filter((r) => pct(r) > pct(us)).length;
    const level = rows.filter((r) => pct(r) === pct(us)).length;
    place = `${level > 1 ? "Tied " : ""}${ordinal(above + 1)}`;
  }
  const { pts, gb } = us.cells;
  let detail: string | undefined;
  if (feed.group === "Big Ten") detail = `${num(us.cells.w)}–${num(us.cells.l)} in conference`;
  else if (pts) detail = count(num(pts), "point");
  else if (gb && /\d|½/.test(gb)) detail = `${gb} ${gb === "1" ? "game" : "games"} back`;
  return { ...recordOf(feed, us.cells), place: `${place} in ${feed.group}`, detail };
}

/** Five rows of the table with Seattle's among them. */
function tableOf(feed: Feed, rows: StandingRow[], us: StandingRow): TableRow[] {
  const at = rows.indexOf(us);
  const from = Math.max(0, Math.min(at - 2, rows.length - TABLE_ROWS));
  return rows.slice(from, from + TABLE_ROWS).map((r) => ({
    pos: String(r.pos),
    team: r.team,
    record: recordOf(feed, r.cells).record,
    value: r.cells[feed.value.cell] ?? "",
    us: r === us,
  }));
}

const link = (title: string, revision: number) =>
  `https://en.wikipedia.org/w/index.php?${new URLSearchParams({ title: title.replace(/ /g, "_"), oldid: String(revision) })}`;

function sourceOf(p: PageRevision): Source {
  return { title: p.title, url: link(p.title, p.revision), revision: p.revision, edited: p.edited };
}

export async function readFeed(
  feed: Feed,
  pages: Map<string, PageRevision>,
  wiki: WikiClient,
  now: Date,
): Promise<TeamData> {
  const today = pacificDate(now);
  const seasons = seasonLabels(feed, now).flatMap((label) => {
    const page = pages.get(feed.page(label));
    return page ? [{ label, page, games: readLog(feed, page.content, label) }] : [];
  });
  const done = (g: Game) => g.result !== null && g.date <= today;
  const current = seasons.find((s) => s.games.some(done));
  if (!current) throw new Error("no season page with a finished game");

  // Standings
  const { page } = current;
  let html: string;
  if ("heading" in feed.table) {
    const { heading } = feed.table;
    const section = sections(page.content).find((s) => heading.test(s.heading));
    if (!section) throw new Error("no standings section on the season page");
    html = (await wiki.render(page.title, section.index)).html;
  } else {
    const { template } = feed.table;
    const t = templates(page.content, template)[0];
    if (!t) throw new Error("no standings table on the season page");
    html = (await wiki.render(`Template:${t.name}`)).html;
  }
  const rows = parseStandings(html);
  const us = rows.find((r) => r.team === feed.tableName);
  if (!us) throw new Error(`${feed.tableName} is not in the standings table`);

  const finished = current.games.filter(done);
  const upcoming = seasons
    .slice(0, seasons.indexOf(current) + 1)
    .flatMap((s) => s.games)
    .filter((g) => g.result === null && g.date >= today)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const next = upcoming[0] ?? null;
  const box = templates(page.content, /^Infobox college sports team season$/)[0]?.params;
  const rank = (k: string) => parseInt(plain(box?.[k] ?? ""), 10);
  const ranking = rank("CFPRank")
    ? `No. ${rank("CFPRank")} in the playoff rankings`
    : rank("APRank")
      ? `No. ${rank("APRank")} in the AP poll`
      : undefined;

  const data: TeamData = {
    id: feed.id,
    season: current.label,
    complete:
      !current.games.some((g) => g.result === null && g.date >= today) &&
      finished.at(-1)!.date <= daysBefore(today, QUIET_DAYS),
    standing: standingOf(feed, rows, us),
    ranking,
    streak: streakOf(finished),
    recent: finished.slice(-RECENT),
    next,
    awaiting: current.games.filter(
      (g) => g.result === null && g.date < today && g.date >= daysBefore(today, LATE_DAYS),
    ),
    table:
      feed.group === "Big Ten"
        ? null
        : {
            caption: `${feed.group.replace(/^the /, "")} standings, ${current.label}`,
            valueLabel: feed.value.label,
            rows: tableOf(feed, rows, us),
          },
    sources: [current, ...seasons.filter((s) => next && s.games.includes(next) && s !== current)].map((s) =>
      sourceOf(s.page),
    ),
  };
  return JSON.parse(JSON.stringify(data)) as TeamData; // Drops undefined, as the saved file does.
}

const NAME = /^[\p{L}\d][\p{L}\d .,'’&()–-]{1,39}$/u;

/** Reasons not to believe new data, given what was on the page before. Empty means it holds up. */
export function doubts(next: TeamData, before: TeamData | null): string[] {
  const out: string[] = [];
  const { gamesPlayed } = next.standing;
  // Names come from a wiki that anyone can edit: a long or odd one is more likely mischief than a team.
  const names = [...next.recent, ...(next.next ? [next.next] : [])].map((g) => g.opponent);
  const odd = names.concat(next.table?.rows.map((r) => r.team) ?? []).find((n) => !NAME.test(n));
  if (odd !== undefined) out.push("a team name that does not look like one");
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
