// The refresh end to end, against saved pages: what each feed reads, and what happens when a
// page is missing, broken or vandalised.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { update } from "../../scripts/update.ts";
import { FEEDS } from "../../src/lib/teams.ts";
import type { Status, TeamData } from "../../src/lib/types.ts";
import type { WikiClient } from "../../src/lib/wiki/client.ts";
import { LiveWiki } from "../../src/lib/wiki/client.ts";
import { ordinal, streakOf } from "../../src/lib/season.ts";
import { readOpen } from "../../src/lib/open/season.ts";
import type { OpenClient } from "../../src/lib/open/client.ts";
import { LiveOpen } from "../../src/lib/open/client.ts";
import { readFeed, seasonLabels } from "../../src/lib/wiki/season.ts";
import { FixtureOpen, FixtureWiki, READ_AT } from "../fixtures/wiki.ts";

const feed = (id: string) => FEEDS.find((f) => f.id === id)!;
const titles = FEEDS.flatMap((f) => seasonLabels(f, READ_AT).map(f.page));

/** The saved pages with one of them changed. */
class Edited extends FixtureWiki {
  private readonly title: string;
  private readonly edit: (s: string) => string;
  constructor(title: string, edit: (s: string) => string) {
    super();
    this.title = title;
    this.edit = edit;
  }
  override async pages(list: string[]) {
    const pages = await super.pages(list);
    const p = pages.get(this.title);
    if (p) pages.set(this.title, { ...p, content: this.edit(p.content) });
    return pages;
  }
}

const read = async (id: string, wiki: WikiClient = new FixtureWiki(), now = READ_AT) =>
  readFeed(feed(id), await wiki.pages(titles), wiki, now);

/** No open files: Wikipedia alone. */
const none: OpenClient = { file: async () => null };
const refresh = async (wiki: WikiClient, dir: URL, now: Date, open: OpenClient = none) =>
  update(wiki, open, dir, now);

const newDir = () => pathToFileURL(`${mkdtempSync(path.join(tmpdir(), "sports-"))}/`);
const saved = <T>(dir: URL, file: string) => JSON.parse(readFileSync(new URL(file, dir), "utf8")) as T;

describe("what each feed reads", () => {
  it.each([
    ["seahawks", "10–5", "2nd in NFC West", "W4"],
    ["storm", "8–36", "15th in the WNBA", "L5"],
    ["kraken", "15–14–7", "5th in the Pacific", "L4"],
    ["mariners", "76–86", "3rd in AL West", "W2"],
    ["uw-football", "9–4", "8th in Big Ten", "W4"],
    ["uw-men", "7–6", "Tied 14th in Big Ten", "L2"],
    ["uw-women", "12–1", "Tied 10th in Big Ten", "W4"],
    ["sounders", "12–12–10", "8th in the West", "L1"],
    ["torrent", "4–0–0–2", "1st in the West", "L1"],
    ["reign", "14–5–11", "8th in the NWSL", "L1"],
  ])("%s", async (id, record, place, streak) => {
    const t = await read(id);
    expect([t.standing.record, t.standing.place, t.streak]).toEqual([record, place, streak]);
    expect(t.recent.length).toBe(id === "torrent" ? 6 : 10);
    for (const g of t.recent) {
      expect(g.date <= "2026-12-28").toBe(true);
      if (!g.pens) expect(g.result === "W").toBe(g.us! > g.them!);
    }
  });

  it("finds the next game, in next year's page when this season is over", async () => {
    expect((await read("seahawks")).next).toMatchObject({
      date: "2027-01-03",
      venue: "away",
      opponent: "Carolina Panthers",
      time: "10:00 AM",
    });
    expect((await read("mariners")).next).toMatchObject({ date: "2027-03-24", opponent: "Red Sox" });
    // February 21 is the season opener. The January friendly before it does not count.
    expect((await read("sounders")).next).toMatchObject({ date: "2027-02-21", opponent: "Real Salt Lake" });
    expect((await read("storm")).next).toBeNull();
  });

  it("reads the odd rows", async () => {
    const kraken = await read("kraken");
    expect(kraken.recent.filter((g) => g.result === "OTL").length).toBe(5);
    expect((await read("sounders")).recent.at(-1)).toMatchObject({
      us: 1,
      them: 1,
      result: "L",
      pens: "2–4",
      playoff: true,
      note: "Wild card",
    });
    const men = await read("uw-men");
    // The postponed trip to Utah in November is not a game; its makeup in December is.
    expect(men.recent.filter((g) => g.opponent === "Utah").map((g) => g.date)).toEqual(["2026-12-05"]);
    expect(men.recent.find((g) => g.opponent === "No. 19 BYU")?.venue).toBe("neutral");
    expect((await read("mariners")).recent.find((g) => g.extra)).toMatchObject({
      us: 6,
      them: 5,
      extra: "10",
    });
  });

  it("shows Seattle in its own table, once", async () => {
    for (const f of FEEDS) {
      const { table } = await read(f.id);
      if (table) expect(table.rows.filter((r) => r.us).length).toBe(1);
    }
  });

  it("keeps both games of a doubleheader", async () => {
    const twice = new Edited("2026 Seattle Mariners season", (s) =>
      s.replace(/(\|-style="background:#bfb;"\n\| 162 .*\n)/, "$1$1"),
    );
    expect((await read("mariners", twice)).recent.slice(-2).map((g) => g.date)).toEqual([
      "2026-09-27",
      "2026-09-27",
    ]);
  });

  it("reads both halves of a doubleheader, and drops a game that was called off", async () => {
    const edited = new Edited("2026 Seattle Mariners season", (t) =>
      t
        .replace("| 161 || September 26 ||", "| 161 || September 27 (1) ||")
        .replace("| 162 || September 27 ||", "| 162 || September 27 (2) ||")
        .replace("|| 5–7 ||", "|| PPD, RAIN; rescheduled ||"),
    );
    const days = (await read("mariners", edited)).recent.map((g) => g.date);
    expect(days.slice(-2)).toEqual(["2026-09-27", "2026-09-27"]);
    expect(days).not.toContain("2026-09-25");
  });

  it("gives a playoff overtime loss no point", async () => {
    const spring = new Edited(
      "2026–27 Seattle Kraken season",
      (t) => `${t}
== Playoffs ==
{|
|-
| 1 || April 20 || Seattle || 2–3 || Vegas || OT || Grubauer
|}`,
    );
    const t = await read("kraken", spring, new Date("2027-04-21T18:00:00Z"));
    expect(t.recent.at(-1)).toMatchObject({ result: "L", playoff: true });
    expect(t.standing.record).toBe("15–14–7");
  });

  it("notices results that it could not read", async () => {
    class Whole extends FixtureWiki {
      override readonly whole: boolean = true;
    }
    // The saved Kraken log is an excerpt, so read as a whole page it is far short of 36 games.
    await expect(read("kraken", new Whole())).rejects.toThrow("results read, but 36 games in the table");
    expect((await read("torrent", new Whole())).gap).toBeUndefined();
  });

  it("says a score is late, then drops it as postponed", async () => {
    const at = async (day: string) =>
      (await read("seahawks", new FixtureWiki(), new Date(`${day}T20:00:00Z`))).awaiting;
    expect(await at("2027-01-03")).toHaveLength(0);
    expect(await at("2027-01-04")).toHaveLength(1);
    expect(await at("2027-01-08")).toHaveLength(0);
  });
});

describe("when something is wrong", () => {
  const storm = "2026 Seattle Storm season";

  it("keeps the last good data and says since when", async () => {
    const dir = newDir();
    await refresh(new FixtureWiki(), dir, READ_AT);
    const good = saved<TeamData>(dir, "teams/storm.json");
    const later = new Date("2026-12-29T13:17:00Z");
    const { status } = await refresh(new Edited(storm, () => "This page has been blanked."), dir, later);
    expect(saved<TeamData>(dir, "teams/storm.json")).toEqual(good);
    expect(status.feeds.storm).toMatchObject({ ok: false, lastGood: "2026-12-28T19:36:30Z" });
    expect(status.feeds.kraken).toMatchObject({ ok: true, lastGood: "2026-12-29T13:17:00Z" });
    expect(saved<Status>(dir, "status.json")).toEqual(status);
  });

  it("does not believe a team name that is not one", async () => {
    const dir = newDir();
    const rude = new Edited(storm, (s) =>
      s.replaceAll("Dallas Wings season|Dallas", "x|BUY <b>NOW</b> at example dot com!!!"),
    );
    expect((await refresh(rude, dir, READ_AT)).status.feeds.storm.ok).toBe(false);
  });

  it("does not believe a season that shrank", async () => {
    const dir = newDir();
    await refresh(new FixtureWiki(), dir, READ_AT);
    class Shrunk extends FixtureWiki {
      override async render(title: string) {
        const page = await super.render(title);
        return {
          ...page,
          html: page.html.replace(
            "<td>15</td>\n<td>14</td>\n<td>7</td>",
            "<td>5</td>\n<td>4</td>\n<td>1</td>",
          ),
        };
      }
    }
    const { status } = await refresh(new Shrunk(), dir, READ_AT);
    expect(status.feeds.kraken.problem).toContain("games played fell from 36 to 10");
  });

  it("changes nothing but the status when Wikipedia is out of reach", async () => {
    const dir = newDir();
    await refresh(new FixtureWiki(), dir, READ_AT);
    const down: WikiClient = {
      whole: true,
      pages: () => Promise.reject(new Error("no answer from Wikipedia")),
      render: () => Promise.reject(new Error("no answer from Wikipedia")),
    };
    const { status } = await refresh(down, dir, new Date("2026-12-29T13:17:00Z"));
    expect(Object.values(status.feeds).every((f) => !f.ok && f.lastGood === "2026-12-28T19:36:30Z")).toBe(
      true,
    );
    expect(saved<TeamData>(dir, "teams/kraken.json").standing.record).toBe("15–14–7");
  });
});

describe("open season files", () => {
  const open = new FixtureOpen();
  it.each([
    ["seahawks", "10–5", "2nd in NFC West", "W4"],
    ["kraken", "15–14–7", "5th in the Pacific", "L4"],
    ["torrent", "4–0–0–2", "Tied 1st in the West", "L1"],
  ])("%s: works out the same record as Wikipedia, and the same games", async (id, record, place, streak) => {
    const t = await readOpen(feed(id), open, READ_AT);
    const w = await read(id);
    expect([t.standing.record, t.standing.place, t.streak]).toEqual([record, place, streak]);
    const line = (x: TeamData) => x.recent.map((g) => [g.date, g.venue, g.us, g.them, g.result].join(" "));
    expect(line(t)).toEqual(line(w));
    // Every row of the table, too.
    const rows = (x: TeamData) => x.table!.rows.map((r) => `${r.team} ${r.record} ${r.value}`).sort();
    expect(rows(t)).toEqual(rows(w));
  });

  it("does not make up a kickoff for the last NFL week", async () => {
    const t = await readOpen(feed("seahawks"), open, new Date("2027-01-04T20:00:00Z"));
    expect(t.next).toMatchObject({ opponent: "Los Angeles Rams", dateNote: "Jan 9 or 10" });
    expect(t.next?.time).toBeUndefined();
  });

  it("falls back to Wikipedia, and says so, when the file is gone", async () => {
    const dir = newDir();
    const { status } = await refresh(new FixtureWiki(), dir, READ_AT, none);
    expect(status.feeds.kraken).toMatchObject({ ok: true, via: "Wikipedia" });
    expect(status.feeds.kraken.warning).toContain("open data");
  });

  it("takes the source that has the newer game", async () => {
    const dir = newDir();
    const behind: OpenClient = {
      file: async (url) => {
        const f = await open.file(url);
        // The file as it was before the Christmas game.
        return f && { ...f, text: f.text.replace(/^(2026_16_LA_SEA,.*?,LA),\d+,SEA,\d+/m, "$1,,SEA,") };
      },
    };
    const { status } = await refresh(new FixtureWiki(), dir, READ_AT, behind);
    expect(status.feeds.seahawks.via).toBe("Wikipedia");
    expect(saved<TeamData>(dir, "teams/seahawks.json").standing.record).toBe("10–5");
  });

  it("speaks up when the two disagree", async () => {
    const wrong: OpenClient = {
      file: async (url) => {
        const f = await open.file(url);
        return f && { ...f, text: f.text.replace(/^(2026_16_LA_SEA,.*?,LA),\d+,SEA,\d+/m, "$1,20,SEA,13") };
      },
    };
    const { status } = await refresh(new FixtureWiki(), newDir(), READ_AT, wrong);
    expect(status.feeds.seahawks.warning).toBe("the sources disagree: 9–6 and 10–5");
  });

  it("tries again, then gives up; a missing file is not an error", async () => {
    let n = 0;
    const down = new LiveOpen(
      async () => (n++, new Response("", { status: 502 })),
      async () => {},
    );
    await expect(down.file("https://github.com/nflverse/x.csv")).rejects.toThrow("nflverse answered 502");
    expect(n).toBe(3);
    const missing = new LiveOpen(async () => new Response("", { status: 404 }));
    expect(await missing.file("https://github.com/nflverse/x.csv")).toBeNull();
  });
});

describe("when to commit", () => {
  const at = (iso: string) => refresh(new FixtureWiki(), dir, new Date(iso), new FixtureOpen());
  const dir = newDir();
  it("only for news, or once a day", async () => {
    expect((await at("2026-12-28T19:00:00Z")).changed).toBe(true);
    expect((await at("2026-12-28T23:00:00Z")).changed).toBe(false);
    expect((await at("2026-12-29T18:00:00Z")).changed).toBe(true);
  });
  it("calls for a person after three days without a read, not before", async () => {
    const broken = new Edited("2026 Seattle Storm season", () => "gone");
    const day = (n: number) =>
      refresh(broken, dir, new Date(Date.UTC(2026, 11, 29 + n, 19)), new FixtureOpen());
    expect((await day(1)).alarms).toEqual([]);
    expect((await day(4)).alarms).toEqual(["storm"]);
  });
  it("survives a broken status file", async () => {
    writeFileSync(new URL("status.json", dir), "{ half a fi");
    const { status } = await refresh(new Edited("2026 Seattle Storm season", () => "gone"), dir, READ_AT);
    expect(status.feeds.storm.lastGood).toMatch(/^2026-10-06T/);
  });
});

describe("asking Wikipedia", () => {
  const answer = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init);
  const page = (title: string) => ({
    title,
    revisions: [{ revid: 7, timestamp: "2026-12-28T00:00:00Z", slots: { main: { content: "text" } } }],
  });

  it("waits and asks again when it is busy, and says who is asking", async () => {
    const answers = [
      answer({ error: { code: "maxlag", info: "" } }),
      answer({}, { status: 503 }),
      answer({ query: { pages: [page("A"), { title: "B", missing: true }] } }),
    ];
    const asked: { url: string; agent: string }[] = [];
    const wiki = new LiveWiki(
      async (url, init) => {
        asked.push({ url: String(url), agent: new Headers(init?.headers).get("user-agent") ?? "" });
        return answers.shift()!;
      },
      async () => {},
    );
    expect([...(await wiki.pages(["A", "B"])).keys()]).toEqual(["A"]);
    expect(asked.length).toBe(3);
    expect(asked[0].url).toContain("maxlag=5");
    expect(asked[0].agent).toMatch(/^sports\.akl\.run/);
    expect(asked[0].agent).not.toContain("@");
  });

  it("gives up after four tries", async () => {
    let n = 0;
    const wiki = new LiveWiki(
      async () => (n++, answer({}, { status: 500 })),
      async () => {},
    );
    await expect(wiki.pages(["A"])).rejects.toThrow("Wikipedia answered 500");
    expect(n).toBe(4);
  });
});

it("counts runs and places", () => {
  const g = (result: "W" | "L" | "OTL" | "D") => ({ result }) as TeamData["recent"][number];
  expect(streakOf([g("W"), g("L"), g("OTL"), g("OTL")])).toBe("L3");
  expect(streakOf([g("L"), g("D")])).toBe("D1");
  expect(streakOf([])).toBe("");
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal).join(" ")).toBe(
    "1st 2nd 3rd 4th 11th 12th 13th 21st 22nd",
  );
});
