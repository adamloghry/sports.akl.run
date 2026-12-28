// The data that ships: every feed is there and in the shape the page expects.
import { describe, expect, it } from "vitest";
import { lore, sonics, status, team } from "../../src/lib/data.ts";
import { byLastGame, lastPlayed, ORDERED } from "../../src/lib/order.ts";
import { runText, score, streakText } from "../../src/lib/show.ts";
import { FEEDS, PARTS } from "../../src/lib/teams.ts";

describe("data/", () => {
  it.each(FEEDS.map((f) => f.id))("%s is complete", (id) => {
    const t = team(id);
    expect(t.standing.record).toMatch(/^\d+(–\d+){1,3}$/);
    expect(t.standing.recordText).toMatch(/^\d+ wins?, /);
    expect(t.streak).toMatch(/^[WLD]\d+$/);
    expect(t.recent.length).toBeGreaterThan(0);
    expect(t.recent.length).toBeLessThanOrEqual(10);
    for (const g of [...t.recent, ...(t.next ? [t.next] : [])]) expect(g.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const s of t.sources)
      expect(s.url).toMatch(
        /^https:\/\/(en\.wikipedia\.org\/w\/index\.php\?title=.+&oldid=\d+|github\.com\/[\w/-]+)$/,
      );
    expect(status.feeds[id].lastGood).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
  it("has a source for every line of the Sonics part", () => {
    for (const t of [...sonics.timeline, sonics.record, sonics.lastGame, sonics.lastHome])
      expect(sonics.sources[t.source]).toBeTruthy();
  });
  it("keeps the parts in order of their latest game, with the Sonics at the end", () => {
    const days = ORDERED.map((p) => lastPlayed(p.id));
    expect(days).toEqual([...days].sort().reverse());
    expect(ORDERED.at(-1)?.id).toBe("sonics");
    expect(new Set(ORDERED.map((p) => p.id)).size).toBe(9);
  });
  it("breaks a tie by the list's own order", () => {
    const tied = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(byLastGame(tied, (p) => (p.id === "c" ? "2026-12-28" : "2026-12-27")).map((p) => p.id)).toEqual([
      "c",
      "a",
      "b",
    ]);
  });
  it("has a source for every fan tradition", () => {
    const { checked, ...told } = lore;
    expect(checked).toMatch(/^\d{4}-/);
    for (const t of Object.values(told)) for (const s of t.sources) expect(s.url).toMatch(/^https:/);
  });
  it("fills nine parts", () => expect(PARTS.length).toBe(9));
});

it("says results in words", () => {
  const base = { date: "2026-12-20", opponent: "Colorado", venue: "away" } as const;
  expect(score({ ...base, us: 4, them: 5, result: "OTL", extra: "OT" })).toBe("4–5 OT");
  expect(score({ ...base, us: 6, them: 5, result: "W", extra: "10" })).toBe("6–5 (10)");
  expect(score({ ...base, us: 1, them: 1, result: "D", pens: "2–4" })).toBe("1–1 (2–4 pens)");
  expect(["W4", "L1", "D2"].map((s) => streakText(s))).toEqual([
    "Won 4 in a row",
    "Lost the last one",
    "Drew 2 in a row",
  ]);
  expect(
    runText(
      [
        { ...base, us: 4, them: 5, result: "OTL" },
        { ...base, us: 3, them: 0, result: "W" },
      ],
      "goals",
    ),
  ).toBe("2 games so far: 1 win, 1 overtime loss. Margin in goals, oldest first: −1, +3.");
});
