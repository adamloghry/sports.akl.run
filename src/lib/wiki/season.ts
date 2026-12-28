// One feed, from Wikipedia's pages to the TeamData that the site shows. Anything that does not
// add up throws, and the refresh then keeps the last good data (scripts/update.ts).
import {
  around,
  count,
  daysBefore,
  LATE_DAYS,
  nextOrOpen,
  ordinal,
  type Part,
  RECENT,
  recordFrom,
  settle,
  streakOf,
} from "../season.ts";
import type { Feed } from "../teams.ts";
import type { Game, Source, Standing, TeamData } from "../types.ts";
import type { PageRevision, WikiClient } from "./client.ts";
import { pacificDate, seasonYears, type Years } from "./dates.ts";
import { parseStandings, type StandingRow } from "./standings.ts";
import { plain, sections, templates } from "./text.ts";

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
    const playoff = /^(playoffs|postseason|MLS Cup)/i.test(s.heading);
    // Bowl games count in a college record. The other leagues keep playoff games out of it.
    for (const g of feed.log(s.body, yearsOf(feed, label)))
      games.push(settle(playoff && feed.group !== "Big Ten" ? { ...g, playoff } : g));
  });
  return games.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

const num = (s: string | undefined) => (s !== undefined && /^\d+$/.test(s) ? Number(s) : 0);

/** The record in the order that the league's own table gives it. */
export function recordOf(feed: Feed, cells: Record<string, string>) {
  // College standings: the overall record is the second set of columns.
  const pre = feed.group === "Big Ten" ? "all" : "";
  const order = Object.keys(cells)
    .filter((k) => k.startsWith(pre) && /^(w|l|d|otw|otl)$/.test(k.slice(pre.length)))
    .map((k) => k.slice(pre.length) as Part);
  return recordFrom(feed, order, (k) => num(cells[pre + k]));
}

function standingOf(feed: Feed, rows: StandingRow[], us: StandingRow): Standing {
  let place = ordinal(us.pos);
  if (feed.group === "Big Ten") {
    // Conference ties share a place, whatever order the table lists them in.
    const pct = (r: StandingRow) => num(r.cells.w) / Math.max(1, num(r.cells.w) + num(r.cells.l));
    const above = rows.filter((r) => pct(r) > pct(us)).length;
    const level = rows.filter((r) => pct(r) === pct(us)).length;
    place = `${level > 1 ? "Tied " : ""}${ordinal(above + 1)}`;
    if (num(us.cells.w) + num(us.cells.l) === 0)
      return { ...recordOf(feed, us.cells), place: "Big Ten play has not started" };
  }
  const { pts, gb } = us.cells;
  let detail: string | undefined;
  if (feed.group === "Big Ten") detail = `${num(us.cells.w)}–${num(us.cells.l)} in conference`;
  else if (pts) detail = count(num(pts), "point");
  else if (gb && /\d|½/.test(gb)) detail = `${gb} ${gb === "1" ? "game" : "games"} back`;
  return { ...recordOf(feed, us.cells), place: `${place} in ${feed.group}`, detail };
}

const link = (title: string, revision: number) =>
  `https://en.wikipedia.org/w/index.php?${new URLSearchParams({ title: title.replace(/ /g, "_"), oldid: String(revision) })}`;

function sourceOf(p: PageRevision): Source {
  return { title: p.title, publisher: "Wikipedia", url: link(p.title, p.revision), edited: p.edited };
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
  const shared: Source[] = [];
  if ("heading" in feed.table) {
    const { heading } = feed.table;
    const section = sections(page.content).find((s) => heading.test(s.heading));
    if (!section) throw new Error("no standings section on the season page");
    html = (await wiki.render(page.title, section.index)).html;
  } else {
    const { template } = feed.table;
    const t = templates(page.content, template)[0];
    if (!t) throw new Error("no standings table on the season page");
    const title = `Template:${t.name}`;
    const table = await wiki.render(title);
    html = table.html;
    shared.push({ title, publisher: "Wikipedia", url: link(title, table.revision) });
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

  // A row that could not be read would vanish without a word. The table knows how many there were.
  const record = recordOf(feed, us.cells);
  const logged = finished.filter((g) => !g.playoff).length;
  const gap = wiki.whole ? record.gamesPlayed - logged : 0;
  if (Math.abs(gap) > 2)
    throw new Error(`${logged} results read, but ${record.gamesPlayed} games in the table`);

  const awaiting = current.games.filter(
    (g) => g.result === null && g.date < today && g.date >= daysBefore(today, LATE_DAYS),
  );
  // Until every team has finished, a place in the table is not yet a place in the playoffs.
  const full = Math.max(...rows.map((r) => num(r.cells.gp)));
  const final = full > 0 && rows.every((r) => num(r.cells.gp) === full);
  const fate = (r: StandingRow) =>
    r.mark ?? (final && r.leadsTo !== undefined ? (r.leadsTo ? "in" : "out") : undefined);

  const data: TeamData = {
    id: feed.id,
    season: current.label,
    standing: standingOf(feed, rows, us),
    ranking,
    gap: gap || undefined,
    streak: streakOf(finished),
    recent: finished.slice(-RECENT),
    next: nextOrOpen(next),
    done:
      !awaiting.length && !current.games.some((g) => g.result === null && g.date >= today) ? true : undefined,
    awaiting,
    table:
      feed.group === "Big Ten"
        ? null
        : {
            caption: `${feed.group.replace(/^the /, "")} standings, ${current.label}`,
            valueLabel: feed.value.label,
            rows: around(
              rows.map((r) => ({
                pos: String(r.pos),
                team: r.team,
                record: recordOf(feed, r.cells).record,
                value: r.cells[feed.value.cell] ?? "",
                us: r === us,
                fate: fate(r),
              })),
            ),
          },
    sources: [
      ...[current, ...seasons.filter((s) => next && s.games.includes(next) && s !== current)].map((s) =>
        sourceOf(s.page),
      ),
      ...shared,
    ],
  };
  return JSON.parse(JSON.stringify(data)) as TeamData; // Drops undefined, as the saved file does.
}
