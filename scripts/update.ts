// Refresh data/ from Wikipedia.
//
//   node scripts/update.ts              read the live pages
//   node scripts/update.ts --fixtures   read tests/fixtures/ instead (no network)
//
// Each feed stands alone: when one cannot be read, or its new numbers do not hold up, its last good
// file stays as it is and data/status.json says since when. The run fails only when every feed does.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FEEDS } from "../src/lib/teams.ts";
import type { Status, TeamData } from "../src/lib/types.ts";
import { LiveWiki, type PageRevision, type WikiClient } from "../src/lib/wiki/client.ts";
import { doubts, readFeed, seasonLabels } from "../src/lib/wiki/season.ts";

const read = <T>(url: URL): T | null => {
  try {
    return JSON.parse(readFileSync(url, "utf8")) as T;
  } catch {
    return null;
  }
};
const write = (url: URL, value: unknown) => writeFileSync(url, `${JSON.stringify(value, null, 2)}\n`);

/** Refresh every feed. `dir` holds teams/<id>.json and status.json. */
export async function update(wiki: WikiClient, dir: URL, now: Date): Promise<Status> {
  mkdirSync(new URL("teams/", dir), { recursive: true });
  const stamp = now.toISOString().replace(/\.\d+Z$/, "Z");
  const before = read<Status>(new URL("status.json", dir));
  const status: Status = { checked: stamp, feeds: {} };

  const titles = FEEDS.flatMap((f) => seasonLabels(f, now).map(f.page));
  let pages = new Map<string, PageRevision>();
  let offline = "";
  try {
    pages = await wiki.pages(titles);
  } catch (e) {
    offline = (e as Error).message;
  }

  for (const feed of FEEDS) {
    const file = new URL(`teams/${feed.id}.json`, dir);
    const last = read<TeamData>(file);
    try {
      if (offline) throw new Error(offline);
      const data = await readFeed(feed, pages, wiki, now);
      const wrong = doubts(data, last);
      if (wrong.length) throw new Error(wrong.join("; "));
      write(file, data);
      status.feeds[feed.id] = { ok: true, lastGood: stamp };
      console.log(`${feed.id}: ${data.standing.record}, ${data.standing.place}, ${data.streak}`);
    } catch (e) {
      const problem = (e as Error).message;
      status.feeds[feed.id] = { ok: false, lastGood: before?.feeds[feed.id]?.lastGood ?? "", problem };
      console.error(`${feed.id}: kept the last good data. ${problem}`);
    }
  }
  write(new URL("status.json", dir), status);
  return status;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL("../", import.meta.url);
  let wiki: WikiClient = new LiveWiki();
  let now = new Date();
  if (process.argv.includes("--fixtures")) {
    const { FixtureWiki, READ_AT } = await import("../tests/fixtures/wiki.ts");
    wiki = new FixtureWiki();
    now = READ_AT;
  }
  const status = await update(wiki, new URL("data/", root), now);
  const failed = Object.values(status.feeds).filter((f) => !f.ok).length;
  console.log(`${FEEDS.length - failed} of ${FEEDS.length} feeds read`);
  if (failed === FEEDS.length) process.exitCode = 1;
}
