// Stand-ins for the live sources: the saved excerpts in this folder. See README.md for what they are.
import { readFileSync } from "node:fs";
import type { OpenClient, OpenFile } from "../../src/lib/open/client.ts";
import type { PageRevision, Rendered, WikiClient } from "../../src/lib/wiki/client.ts";

/** When the excerpts were read. */
export const READ_AT = new Date("2026-12-28T19:36:30Z");

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** Page title: file, revision, when that revision was saved. */
const PAGES: Record<string, [string, number, string]> = {
  "2026 Seattle Seahawks season": ["seahawks-2026", 1393409096, "2026-12-26T17:52:39Z"],
  "2026 Seattle Mariners season": ["mariners-2026", 1392716396, "2026-12-21T18:05:51Z"],
  "2027 Seattle Mariners season": ["mariners-2027", 1392887959, "2026-12-22T20:27:39Z"],
  "2026–27 Seattle Kraken season": ["kraken-2026-27", 1393178954, "2026-12-24T21:10:38Z"],
  "2026 Seattle Sounders FC season": ["sounders-2026", 1393180487, "2026-12-24T21:25:51Z"],
  "2027 Seattle Sounders FC season": ["sounders-2027", 1393180251, "2026-12-24T21:23:43Z"],
  "2026 Seattle Storm season": ["storm-2026", 1378892095, "2026-10-06T19:36:10Z"],
  "2026 Seattle Reign FC season": ["reign-2026", 1388520731, "2026-11-28T15:39:55Z"],
  "2026–27 Seattle Torrent season": ["torrent-2026-27", 1393632286, "2026-12-28T03:13:32Z"],
  "2026 Washington Huskies football team": ["uw-football-2026", 1392949097, "2026-12-23T05:13:24Z"],
  "2026–27 Washington Huskies men's basketball team": ["uw-men-2026-27", 1392728867, "2026-12-21T19:46:03Z"],
  "2026–27 Washington Huskies women's basketball team": [
    "uw-women-2026-27",
    1393715195,
    "2026-12-28T17:42:01Z",
  ],
};

const TABLES: Record<string, string> = {
  "2026 Seattle Seahawks season": "nfc-west-2026",
  "2026 Seattle Mariners season": "al-west-2026",
  "2026–27 Seattle Kraken season": "pacific-2026-27",
  "2026 Seattle Sounders FC season": "mls-west-2026",
  "2026 Seattle Storm season": "wnba-2026",
  "2026 Seattle Reign FC season": "nwsl-2026",
  "2026–27 Seattle Torrent season": "pwhl-west-2026-27",
  "Template:2026 Big Ten Conference football standings": "big-ten-football-2026",
  "Template:2026–27 Big Ten Conference men's basketball standings": "big-ten-men-2026-27",
  "Template:2026–27 Big Ten women's basketball standings": "big-ten-women-2026-27",
};

export class FixtureWiki implements WikiClient {
  readonly whole: boolean = false;
  async pages(titles: string[]): Promise<Map<string, PageRevision>> {
    return new Map(
      titles.flatMap((title) => {
        const known = PAGES[title];
        if (!known) return [];
        const [file, revision, edited] = known;
        return [[title, { title, revision, edited, content: read(`pages/${file}.wiki`) }] as const];
      }),
    );
  }

  async render(title: string): Promise<Rendered> {
    const file = TABLES[title];
    if (!file) throw new Error(`no saved table for ${title}`);
    return { html: read(`tables/${file}.html`), revision: PAGES[title]?.[1] ?? 0 };
  }
}

/** Ending of the address: file, when the publisher rebuilt it. */
const FILES: Record<string, [string, string]> = {
  "schedules/games.csv": ["nfl-games", "2026-12-28T19:36:01Z"],
  "nhl_schedule_2027.csv": ["nhl-schedule-2027", "2026-12-28T08:10:14Z"],
  "shots_by_period_2027.csv": ["nhl-periods-2027", "2026-12-28T08:08:55Z"],
  "pwhl_schedule_2027.csv": ["pwhl-schedule-2027", "2026-12-28T08:05:22Z"],
};

export class FixtureOpen implements OpenClient {
  async file(url: string): Promise<OpenFile | null> {
    const known = Object.entries(FILES).find(([end]) => url.endsWith(end))?.[1];
    return known ? { text: read(`open/${known[0]}.csv`), modified: known[1] } : null;
  }
}
