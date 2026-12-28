// Refresh data/ from the open season files and Wikipedia.
//
//   node scripts/update.ts              read the live sources
//   node scripts/update.ts --fixtures   read tests/fixtures/ instead (no network)
//
// Each feed stands alone: when one cannot be read, or its new numbers do not hold up, its last good
// file stays as it is and data/status.json says since when.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LiveOpen, type OpenClient } from "../src/lib/open/client.ts";
import { readOpen } from "../src/lib/open/season.ts";
import { doubts } from "../src/lib/season.ts";
import { FEEDS, type Feed } from "../src/lib/teams.ts";
import type { Status, TeamData } from "../src/lib/types.ts";
import { LiveWiki, type WikiClient } from "../src/lib/wiki/client.ts";
import { readFeed, seasonLabels } from "../src/lib/wiki/season.ts";

/** The page's "read" time may not get older than this, even when no number changed. */
const DAILY_HOURS = 20;
/** A feed that has failed for this long needs a person. */
const ALARM_DAYS = 3;

const read = <T>(url: URL): T | null => {
  try {
    return JSON.parse(readFileSync(url, "utf8")) as T;
  } catch {
    return null;
  }
};
const write = (url: URL, value: unknown) => writeFileSync(url, `${JSON.stringify(value, null, 2)}\n`);

const hours = (from: string | undefined, to: Date) =>
  (to.getTime() - Date.parse(from || "1970-01-01")) / 3_600_000;
/** What a reader would see change: the files behind the numbers are rebuilt more often than they change. */
const shown = (t: TeamData | null) => JSON.stringify(t && { ...t, sources: t.sources.map((s) => s.title) });
const say = (e: unknown) => (e as Error).message;

interface Reading {
  data: TeamData;
  via: "open data" | "Wikipedia";
  warning?: string;
}

/** Read every source a feed has, drop what does not hold up, and take the one that is further on. */
async function best(feed: Feed, wiki: WikiClient, open: OpenClient, now: Date, last: TeamData | null) {
  const sources: [Reading["via"], () => Promise<TeamData>][] = [
    [
      "Wikipedia",
      async () => readFeed(feed, await wiki.pages(seasonLabels(feed, now).map(feed.page)), wiki, now),
    ],
  ];
  if (feed.open) sources.unshift(["open data", () => readOpen(feed, open, now)]);

  const good: Reading[] = [];
  const bad: string[] = [];
  for (const [via, get] of sources) {
    try {
      const data = await get();
      const wrong = doubts(feed, data, last);
      if (wrong.length) throw new Error(wrong.join("; "));
      good.push({ data, via });
    } catch (e) {
      bad.push(`${via}: ${say(e)}`);
    }
  }
  if (!good.length) throw new Error(bad.join(". "));

  // The first source wins unless another has a newer season or more games.
  const ahead = (a: TeamData, b: TeamData) =>
    a.season > b.season || (a.season === b.season && a.standing.gamesPlayed > b.standing.gamesPlayed);
  const pick = good.reduce((a, b) => (ahead(b.data, a.data) ? b : a));
  const other = good.find((r) => r !== pick)?.data;
  const same = pick.data.standing;
  if (
    other &&
    other.season === pick.data.season &&
    other.standing.gamesPlayed === same.gamesPlayed &&
    other.standing.record !== same.record
  )
    bad.push(`the sources disagree: ${same.record} and ${other.standing.record}`);
  addFates(pick.data, [other, last]);
  return { ...pick, warning: bad.length ? bad.join(". ") : undefined };
}

/** The open files do not say who is in the playoffs; Wikipedia's table does. A team that is in or out
    stays so for the season, so the last known mark also covers a night when Wikipedia cannot be read. */
function addFates(data: TeamData, from: (TeamData | null | undefined)[]) {
  for (const row of data.table?.rows ?? [])
    for (const t of from)
      if (t?.season === data.season) row.fate ??= t.table?.rows.find((r) => r.team === row.team)?.fate;
}

export interface Outcome {
  status: Status;
  /** Worth a deploy: a number changed, a feed broke or recovered, or a day has passed. */
  changed: boolean;
  /** Feeds that have not been read for days. */
  alarms: string[];
}

/** Refresh every feed. `dir` holds teams/<id>.json and status.json. */
export async function update(wiki: WikiClient, open: OpenClient, dir: URL, now: Date): Promise<Outcome> {
  mkdirSync(new URL("teams/", dir), { recursive: true });
  const stamp = now.toISOString().replace(/\.\d+Z$/, "Z");
  const before = read<Status>(new URL("status.json", dir));
  const status: Status = { checked: stamp, feeds: {} };
  const alarms: string[] = [];
  const daily = hours(before?.checked, now) >= DAILY_HOURS;
  let changed = daily;

  for (const feed of FEEDS) {
    const file = new URL(`teams/${feed.id}.json`, dir);
    const last = read<TeamData>(file);
    const was = before?.feeds?.[feed.id];
    try {
      const { data, via, warning } = await best(feed, wiki, open, now, last);
      if (shown(data) !== shown(last)) changed = true;
      if (daily || shown(data) !== shown(last)) write(file, data);
      if (was && !was.ok) changed = true;
      status.feeds[feed.id] = { ok: true, lastGood: stamp, via, warning };
      console.log(`${feed.id}: ${data.standing.record}, ${data.standing.place}, ${data.streak} (${via})`);
      if (warning) console.warn(`${feed.id}: ${warning}`);
    } catch (e) {
      // With no record of the last good read, the age of the source itself is the honest date.
      const lastGood = was?.lastGood || (last?.sources[0]?.edited ?? "");
      if (!was || was.ok) changed = true;
      status.feeds[feed.id] = { ok: false, lastGood, problem: say(e), via: was?.via };
      if (hours(lastGood, now) > ALARM_DAYS * 24) alarms.push(feed.id);
      console.error(`${feed.id}: kept the last good data. ${say(e)}`);
    }
  }
  write(new URL("status.json", dir), status);
  return { status, changed, alarms };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL("../", import.meta.url);
  let wiki: WikiClient = new LiveWiki();
  let open: OpenClient = new LiveOpen();
  let now = new Date();
  if (process.argv.includes("--fixtures")) {
    const fixtures = await import("../tests/fixtures/wiki.ts");
    wiki = new fixtures.FixtureWiki();
    open = new fixtures.FixtureOpen();
    now = fixtures.READ_AT;
  }
  const { status, changed, alarms } = await update(wiki, open, new URL("data/", root), now);
  const failed = Object.values(status.feeds).filter((f) => !f.ok).length;
  console.log(
    `${FEEDS.length - failed} of ${FEEDS.length} feeds read. ${changed ? "Changed" : "Nothing new"}.`,
  );
  const alarm = failed === FEEDS.length ? "every feed" : alarms.join(", ");
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\nalarm=${alarm}\n`);
}
