// The refresh end to end, against saved pages: what each feed reads, and what happens when a
// page is missing, broken or vandalised.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { update } from "../../scripts/update.ts";
import { FEEDS } from "../../src/lib/teams.ts";
import type { Status, TeamData } from "../../src/lib/types.ts";
import type { WikiClient } from "../../src/lib/wiki/client.ts";
import { LiveWiki } from "../../src/lib/wiki/client.ts";
import { ordinal, readFeed, seasonLabels, streakOf } from "../../src/lib/wiki/season.ts";
import { FixtureWiki, READ_AT } from "../fixtures/wiki.ts";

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
    ["sounders", "12–12–10", "8th in the West", "D1"],
    ["torrent", "4–0–0–2", "1st in the West", "L1"],
    ["reign", "14–5–11", "8th in the NWSL", "L1"],
  ])("%s", async (id, record, place, streak) => {
    const t = await read(id);
    expect([t.standing.record, t.standing.place, t.streak]).toEqual([record, place, streak]);
    expect(t.recent.length).toBe(id === "torrent" ? 6 : 10);
    for (const g of t.recent) {
      expect(g.date <= "2026-12-28").toBe(true);
      expect(g.result === "W").toBe(g.us! > g.them!);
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
      result: "D",
      pens: "2–4",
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

  it("does not call a season over while a playoff game may still be named", async () => {
    // The bowl was six days before; two weeks later the season reads as over.
    expect((await read("uw-football")).complete).toBe(false);
    expect((await read("uw-football", new FixtureWiki(), new Date("2027-01-06T18:00:00Z"))).complete).toBe(
      true,
    );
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
    await update(new FixtureWiki(), dir, READ_AT);
    const good = saved<TeamData>(dir, "teams/storm.json");
    const later = new Date("2026-12-29T13:17:00Z");
    const status = await update(new Edited(storm, () => "This page has been blanked."), dir, later);
    expect(saved<TeamData>(dir, "teams/storm.json")).toEqual(good);
    expect(status.feeds.storm).toMatchObject({ ok: false, lastGood: "2026-12-28T18:55:00Z" });
    expect(status.feeds.kraken).toEqual({ ok: true, lastGood: "2026-12-29T13:17:00Z" });
    expect(saved<Status>(dir, "status.json")).toEqual(status);
  });

  it("does not believe a team name that is not one", async () => {
    const dir = newDir();
    const rude = new Edited(storm, (s) =>
      s.replaceAll("Dallas Wings season|Dallas", "x|BUY <b>NOW</b> at example dot com!!!"),
    );
    expect((await update(rude, dir, READ_AT)).feeds.storm.ok).toBe(false);
  });

  it("does not believe a season that shrank", async () => {
    const dir = newDir();
    await update(new FixtureWiki(), dir, READ_AT);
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
    const status = await update(new Shrunk(), dir, READ_AT);
    expect(status.feeds.kraken.problem).toBe("games played fell from 36 to 10");
  });

  it("changes nothing but the status when Wikipedia is out of reach", async () => {
    const dir = newDir();
    await update(new FixtureWiki(), dir, READ_AT);
    const down: WikiClient = {
      pages: () => Promise.reject(new Error("no answer from Wikipedia")),
      render: () => Promise.reject(new Error("no answer from Wikipedia")),
    };
    const status = await update(down, dir, new Date("2026-12-29T13:17:00Z"));
    expect(Object.values(status.feeds).every((f) => !f.ok && f.lastGood === "2026-12-28T18:55:00Z")).toBe(
      true,
    );
    expect(saved<TeamData>(dir, "teams/kraken.json").standing.record).toBe("15–14–7");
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
