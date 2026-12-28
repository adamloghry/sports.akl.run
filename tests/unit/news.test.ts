// The words that people choose: news, fun facts, and the script that picks a fact.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { artOf, events, facts, factsOf, newsOf } from "../../src/lib/data.ts";
import {
  ART,
  artFor,
  factProblems,
  factsFor,
  gameFor,
  newsFor,
  type NewsItem,
  newsProblems,
} from "../../src/lib/news.ts";
import { PARTS } from "../../src/lib/teams.ts";

const link = { publisher: "KOMO", title: "A story", url: "https://komonews.com/a-story" };
const item = (over: Partial<NewsItem> = {}): NewsItem => ({
  id: "kraken-one",
  part: "kraken",
  text: "Something happened.",
  date: "2026-12-20",
  checked: "2026-12-28",
  expires: "2027-01-10",
  approved: "2026-12-29",
  sources: [link],
  ...over,
});

describe("news", () => {
  it("in the repository is approved, sourced and in date order of its own rules", () => {
    expect(newsProblems(events)).toEqual([]);
    for (const p of PARTS) expect(newsOf(p.id).length).toBeLessThanOrEqual(3);
  });
  it.each<[string, Partial<NewsItem>, string]>([
    ["no source", { sources: [] }, "no source"],
    ["a source with no address", { sources: [{ ...link, url: "komonews.com" }] }, "not a web address"],
    [
      "an address that is not https",
      { sources: [{ ...link, url: "http://komonews.com/a" }] },
      "not a web address",
    ],
    ["no yes from the owner", { approved: undefined }, "not approved"],
    ["a day that does not exist", { expires: "2027-02-31" }, "expires is not a date"],
    ["no end", { expires: "2027-12-01" }, "more than 90 days"],
    ["an end before its check", { expires: "2026-12-01" }, "expires before it was checked"],
    ["too many words", { text: "x".repeat(131) }, "131 characters"],
    ["an unknown team", { part: "pilots" }, "no such team"],
    ["another team's drawing", { art: { kind: "dragon" } }, "not drawn for kraken"],
    ["an unknown drawing", { art: { kind: "constructor" } }, "no such drawing"],
    ["a badge with nothing on it", { art: { kind: "badge" } }, "takes 1 to 3 characters"],
    ["a badge with too much on it", { art: { kind: "badge", text: "1,734" } }, "takes 1 to 3 characters"],
    [
      "a game for no team",
      { game: { feed: "x", date: "2027-01-05", opponent: "Y", venue: "home" } },
      "game is incomplete",
    ],
  ])("refuses %s", (_, over, problem) => {
    expect(newsProblems([item(over)]).join("; ")).toContain(problem);
  });
  it("takes a draft only when told to", () => {
    expect(newsProblems([item({ approved: undefined })], { drafts: true })).toEqual([]);
  });
  it("refuses a fourth item for a team, and two with one id", () => {
    const four = ["a", "b", "c", "d"].map((id) => item({ id }));
    expect(newsProblems(four)).toEqual(["kraken: 4 items, more than 3"]);
    expect(newsProblems([item(), item()]).join()).toContain("needs an id of its own");
  });
  it("shows an item on its last day and not the day after", () => {
    expect(newsFor([item()], "kraken", "2027-01-10")).toHaveLength(1);
    expect(newsFor([item()], "kraken", "2027-01-11")).toEqual([]);
    expect(newsFor([item()], "storm", "2027-01-10")).toEqual([]);
  });
  it("gives the emblem back when the item expires", () => {
    const n = [item({ expires: "2026-12-30" }), item({ id: "b", art: { kind: "puck", text: "100" } })];
    expect(artFor(n, "kraken", "2026-12-29")).toEqual({ kind: "puck", text: "100" });
    expect(artFor(n, "kraken", "2027-01-11")).toBeUndefined();
  });
  it("lists a game only until its day", () => {
    const n = [item({ game: { feed: "kraken", date: "2027-01-05", opponent: "Utah", venue: "away" } })];
    expect(gameFor(n, "kraken", "2027-01-05")?.opponent).toBe("Utah");
    expect(gameFor(n, "kraken", "2027-01-06")).toBeUndefined();
    expect(gameFor(n, "storm", "2027-01-05")).toBeUndefined();
  });
  it("can draw every change that it accepts", () => {
    const emblem = readFileSync(new URL("../../src/components/Emblem.astro", import.meta.url), "utf8");
    for (const kind of Object.keys(ART)) expect(emblem).toContain(`is("${kind}")`);
    if (!events.length)
      for (const p of PARTS) expect(process.env.DRAFTS ? undefined : artOf(p.id)).toBeUndefined();
  });
  it("is out of the refresh job's reach", () => {
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
    expect(read("../../scripts/update.ts")).not.toMatch(/events\.json|facts\.json/);
    const job = read("../../.github/workflows/refresh.yml").split("\n  commit:")[1];
    expect(job.match(/git add .*/g)).toEqual(["git add data/teams data/status.json"]);
    expect(job.match(/cp new-data\S*/g)).toEqual(["cp new-data/teams/*.json", "cp new-data/status.json"]);
  });
});

describe("fun facts", () => {
  it("has 10 to 20 for every part, each with a source", () => {
    expect(factProblems(facts.teams)).toEqual([]);
    for (const p of PARTS) expect(factsOf(p.id).length).toBeGreaterThanOrEqual(1);
  });
  it("hides one that is due for another look", () => {
    const teams = {
      kraken: [
        { text: "A", sources: [link], recheck: "2027-06-01" },
        { text: "B", sources: [link] },
      ],
    };
    expect(factsFor(teams, "kraken", "2027-05-31")).toHaveLength(2);
    expect(factsFor(teams, "kraken", "2027-06-01").map((f) => f.text)).toEqual(["B"]);
  });
  it("notices too few, a missing source and a repeat", () => {
    const f = { text: "A", sources: [link] };
    const said = factProblems({ kraken: [f, f, { text: "C", sources: [] }] }).join("; ");
    for (const p of ["kraken: 3 facts, not 10 to 20", "twice in the file", "no source"])
      expect(said).toContain(p);
  });
});

describe("the script that picks a fact", () => {
  const code = readFileSync(new URL("../../public/facts.js", import.meta.url), "utf8");
  /** Runs the real file against a page that is only what it needs. */
  const run = (random: number[], over: object = {}) => {
    let css = "";
    const rolls = [...random];
    const document = {
      currentScript: { dataset: { facts: "storm:3 kraken:15" } },
      adoptedStyleSheets: [] as object[],
    };
    const CSSStyleSheet = class {
      replaceSync(text: string) {
        css = text;
      }
    };
    const math = { floor: Math.floor, random: () => rolls.shift()! };
    vm.runInNewContext(code, { document, CSSStyleSheet, Math: math, Number, ...over });
    return {
      picks: [...css.matchAll(/#(\w+)-facts > :nth-child\((\d+)\)/g)].map((m) => [m[1], Number(m[2])]),
      document,
    };
  };
  it("picks for each team on its own", () => {
    expect(run([0, 0.5]).picks).toEqual([
      ["storm", 1],
      ["kraken", 8],
    ]);
  });
  it("can reach the first and the last, and nothing beyond", () => {
    expect(run([0, 0]).picks.map((p) => p[1])).toEqual([1, 1]);
    expect(run([0.999999, 0.999999]).picks.map((p) => p[1])).toEqual([3, 15]);
  });
  it("reaches every fact, about evenly", () => {
    const seen = new Array<number>(15).fill(0);
    for (let i = 0; i < 6000; i++) seen[Number(run([0, Math.random()]).picks[1][1]) - 1]++;
    for (const n of seen) expect(n).toBeGreaterThan(250);
  });
  it("moves to the next fact when the button is pressed, reads it out, and comes round again", () => {
    let css = "";
    let press = (_: object) => {};
    const told = { textContent: "" };
    const facts = ["one", "two", "three"].map((t) => ({ firstElementChild: { textContent: t } }));
    const document = {
      currentScript: { dataset: { facts: "storm:3 kraken:15" } },
      adoptedStyleSheets: [],
      addEventListener: (_: string, f: typeof press) => (press = f),
      getElementById: (id: string) => (id === "told" ? told : { children: facts }),
    };
    const CSSStyleSheet = class {
      replaceSync(text: string) {
        css = text;
      }
    };
    vm.runInNewContext(code, {
      document,
      CSSStyleSheet,
      Map,
      Number,
      Math: { floor: Math.floor, random: () => 0.4 },
    });
    const shown = () => [...css.matchAll(/:nth-child\((\d+)\)/g)].map((m) => Number(m[1]));
    const button = { target: { closest: () => ({ dataset: { part: "storm" } }) } };
    expect(shown()).toEqual([2, 7]);
    press(button);
    expect([shown(), told.textContent]).toEqual([[3, 7], "three"]);
    press(button);
    expect([shown(), told.textContent]).toEqual([[1, 7], "one"]);
    press({ target: { closest: () => null } });
    expect(shown()).toEqual([1, 7]);
  });
  it("leaves the first fact alone in a browser that cannot do it", () => {
    expect(run([0, 0], { CSSStyleSheet: undefined }).document.adoptedStyleSheets).toEqual([]);
  });
});
