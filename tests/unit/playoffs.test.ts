// Season endings and the playoff line: said only when a source says it.
import { describe, expect, it } from "vitest";
import { playoffs, ruleOf, team } from "../../src/lib/data.ts";
import { endingOf, type Rule, ruleProblems, seasonOver, withLine } from "../../src/lib/playoffs.ts";
import { FEEDS } from "../../src/lib/teams.ts";
import type { Game, TableRow, TeamData } from "../../src/lib/types.ts";
import { parseStandings } from "../../src/lib/wiki/standings.ts";

const game = (date: string, more: Partial<Game> = {}): Game => ({
  date,
  opponent: "Portland",
  venue: "home",
  us: 1,
  them: 2,
  result: "L",
  ...more,
});
const row = (pos: number, more: Partial<TableRow> = {}): TableRow => ({
  pos: String(pos),
  team: `Team ${pos}`,
  record: "1–1",
  value: "1",
  us: false,
  ...more,
});
const with_ = (id: string, last: Game, more: Partial<TeamData> = {}): TeamData => ({
  ...team(id),
  recent: [last],
  done: true,
  table: null,
  ...more,
});
const rule: Rule = {
  feed: "storm",
  season: "2026",
  top: 3,
  places: "the top 3",
  sources: [{ publisher: "A", title: "B", url: "https://example.com/" }],
};

describe("when a season is over", () => {
  it("waits for the source to run out of games", () => {
    const t = with_("sounders", game("2026-06-01"), { done: undefined });
    expect(seasonOver(t, game("2026-07-20"), "2026-06-30")).toBe(false);
  });
  it("does not take the days before the playoffs for the end", () => {
    const t = with_("kraken", game("2027-04-15"));
    expect(seasonOver(t, null, "2027-04-17")).toBe(false);
    expect(seasonOver(t, null, "2027-05-07")).toBe(true);
  });
  it("goes by a next game that is months away, or by an Out in the standings", () => {
    const t = with_("reign", game("2026-11-08"));
    expect(seasonOver(t, game("2027-02-13"), "2026-11-09")).toBe(true);
    expect(seasonOver(t, game("2026-11-15"), "2026-11-09")).toBe(false);
    const out = with_("storm", game("2026-09-23"), {
      table: { caption: "", valueLabel: "", rows: [row(15, { us: true, fate: "out" })] },
    });
    expect(seasonOver(out, null, "2026-09-24")).toBe(true);
  });
});

describe("how it ended", () => {
  it.each([
    ["sounders", { note: "Wild card", playoff: true }, "Lost in the wild card round"],
    ["reign", { note: "Quarterfinals", playoff: true }, "Lost in the quarterfinals"],
    ["seahawks", { note: "Divisional round", playoff: true }, "Lost in the divisional round"],
    ["seahawks", { note: "Super Bowl", playoff: true, result: "W" }, "Won the Super Bowl"],
    ["sounders", { note: "MLS Cup", playoff: true, result: "W" }, "Won the MLS Cup"],
    ["uw-football", { note: "Independence Bowl", result: "W" }, "Won the Independence Bowl"],
    ["uw-men", { note: "NCAA tournament: first round" }, "Lost in the NCAA tournament"],
    // Winning a round is not how a season ends, and a rivalry is not a round.
    ["seahawks", { note: "NFC Championship Game", playoff: true, result: "W" }, null],
    ["uw-men", { note: "Rivalry" }, null],
    ["kraken", { playoff: true }, null],
    ["kraken", {}, null],
  ] as [string, Partial<Game>, string | null][])("%s %o", (id, last, said) => {
    expect(endingOf(with_(id, game("2027-01-10", last)))).toBe(said);
  });
  it("falls back on what a person read, for that season alone", () => {
    expect(endingOf(with_("mariners", game("2026-09-27")), { ...rule, ending: "Missed the playoffs" })).toBe(
      "Missed the playoffs",
    );
    expect(ruleOf({ ...team("mariners"), season: "1999" })).toBeUndefined();
  });
});

describe("the playoff line", () => {
  const at = (rows: TableRow[], r?: Rule) => withLine(rows, r).findIndex((x) => x.line);
  it("goes above the first team that is out of the places", () => {
    expect(
      at(
        [1, 2, 3, 4, 5].map((n) => row(n)),
        rule,
      ),
    ).toBe(3);
  });
  it("is left out when it would be a guess", () => {
    expect(at([1, 2, 3, 4].map((n) => row(n)))).toBe(-1); // No rule for this season.
    expect(
      at(
        [1, 2, 3, 3].map((n) => row(n)),
        rule,
      ),
    ).toBe(-1); // Level teams on both sides.
    expect(
      at(
        [1, 2, 3, 3, 5].map((n) => row(n)),
        rule,
      ),
    ).toBe(-1);
    expect(
      at(
        [11, 12, 13].map((n) => row(n)),
        rule,
      ),
    ).toBe(-1); // Not among the rows shown.
  });
});

it("reads the marks in the standings, and only those it knows", () => {
  const tr = (...c: string[]) => `<tr>${c.join("")}</tr>`;
  const td = (s: string) => `<td>${s}</td>`;
  const rows = parseStandings(
    `<table>${tr(...["Pos", "Team", "Pld", "W", "L", "Pts", "Qualification"].map((h) => `<th>${h}</th>`))}
    ${tr(td("1"), td("Portland (Q)"), td("9"), td("8"), td("1"), td("24"), '<td rowspan="2">Playoffs</td>')}
    ${tr(td("2"), td("x – Seattle"), td("9"), td("7"), td("2"), td("21"))}
    ${tr(td("3"), td("e — Denver"), td("9"), td("6"), td("3"), td("18"), td(""))}
    ${tr(td("4"), td("c – Boston"), td("9"), td("6"), td("3"), td("18"), td(""))}
    ${tr(td("5"), td("Arizona †"), td("9"), td("6"), td("3"), td("18"), td(""))}</table>`,
  );
  expect(rows.map((r) => [r.team, r.mark, r.leadsTo])).toEqual([
    ["Portland", "in", "Playoffs"],
    ["Seattle", "in", "Playoffs"],
    ["Denver", "out", ""],
    ["Boston", undefined, ""],
    ["Arizona", undefined, ""],
  ]);
});

// Nothing here may depend on today's numbers: the refresh job runs these tests before it commits.
it("ships with a source for every rule", () => {
  expect(
    ruleProblems(
      playoffs.seasons,
      FEEDS.map((f) => f.id),
    ),
  ).toEqual([]);
  expect(ruleProblems([{ ...rule, sources: [] }, rule], ["storm"]).length).toBe(2);
});
