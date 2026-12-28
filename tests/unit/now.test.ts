// public/now.js on clocks of every kind. A small stand-in for the page is enough: it touches little.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { artName, isNew } from "../../src/lib/news.ts";
import { coming, plainRecord, startOf } from "../../src/lib/show.ts";

const code = readFileSync(new URL("../../public/now.js", import.meta.url), "utf8");
const READ = "2026-12-28T19:36:30Z";

/** Two games on the list (tonight and tomorrow), one spare out of sight. */
function open(now: string) {
  const line = (day: string, start: string, text: string, hidden = false) => {
    const time = { textContent: text };
    const label = { textContent: "Next" };
    return {
      dataset: { day, start },
      hidden,
      time,
      label,
      classes: [] as string[],
      added: [] as string[],
      classList: { add(this: void, _: string) {} },
      querySelector: (q: string) => (q === "time" ? time : label),
      append(e: { textContent: string }) {
        this.added.push(e.textContent);
      },
    };
  };
  const list = [
    line("2026-12-28", "2026-12-29T03:00:00Z", "Mon, Dec 28"),
    line("2026-12-29", "2026-12-30T01:00:00Z", "Tue, Dec 29"),
    line("2026-12-31", "2026-12-31T22:00:00Z", "Thu, Dec 31", true),
  ];
  const next = line("2026-12-28", "2026-12-29T03:00:00Z", "Mon, Dec 28");
  for (const l of [...list, next]) l.classList = { add: (c: string) => void l.classes.push(c) };
  const updated = { dateTime: READ, textContent: "Dec 28, 2026, 11:36 AM" };
  const at = Date.parse(now);
  class Clock extends Date {
    static override now() {
      return at;
    }
  }
  runInNewContext(code, {
    Date: Clock,
    Intl,
    Math,
    Number,
    Object,
    document: {
      getElementById: () => updated,
      querySelectorAll: (q: string) => (q === ".soon li" ? list : [next]),
      createElement: () => ({}),
      addEventListener: (_: string, f: () => void) => f(),
    },
  });
  return {
    updated: updated.textContent,
    list: list.filter((l) => !l.hidden).map((l) => [l.time.textContent, ...l.added].join(" ")),
    next: `${next.label.textContent} ${next.time.textContent}`,
    today: list.filter((l) => l.classes.includes("today")).length,
  };
}

describe("now.js", () => {
  it("adds the age and the day in the afternoon before a game", () => {
    expect(open("2026-12-28T22:00:00Z")).toEqual({
      updated: "2 hours ago, Dec 28, 2026, 11:36 AM",
      list: ["Tonight", "Tomorrow"],
      next: "Next Tonight",
      today: 1,
    });
  });
  it("says that the score is to come once the start has passed, and never that a game is over", () => {
    const late = open("2026-12-29T07:30:00Z"); // 11:30 PM in Seattle: over or not, a clock cannot know.
    expect(late.list).toEqual(["Tonight Score to come", "Tomorrow"]);
    expect(late.next).toBe("Score to come: Tonight");
  });
  it("drops a game when its day is over in Seattle, and shows the spare", () => {
    const next = open("2026-12-29T09:00:00Z"); // 1 AM in Seattle.
    expect(next.list).toEqual(["Tonight", "Thu, Dec 31"]);
    expect(next.next).toBe("Score to come: Mon, Dec 28");
  });
  it("goes by Seattle's day, not by the visitor's or UTC's", () => {
    // Already December 29 in London and in UTC.
    expect(open("2026-12-29T02:00:00Z").list[0]).toBe("Tonight");
  });
  it("leaves the page as built when the visitor's clock is wrong", () => {
    expect(open("2026-12-27T12:00:00Z")).toEqual({
      updated: "Dec 28, 2026, 11:36 AM",
      list: ["Mon, Dec 28", "Tue, Dec 29"],
      next: "Next Mon, Dec 28",
      today: 0,
    });
  });
  it("counts in minutes, hours and days", () => {
    const age = (now: string) => open(now).updated.split(",")[0];
    expect(age("2026-12-28T19:37:00Z")).toBe("just now");
    expect(age("2026-12-28T20:16:30Z")).toBe("40 minutes ago");
    expect(age("2026-12-28T20:40:00Z")).toBe("1 hour ago");
    expect(age("2027-01-01T19:40:00Z")).toBe("4 days ago");
  });
});

describe("dates", () => {
  it("gives the year of a day to come only when it is another year", () => {
    expect(coming({ date: "2026-12-31" }, "2026-12-28")).toBe("Thu, Dec 31");
    expect(coming({ date: "2027-08-28" }, "2026-12-28")).toBe("Sat, Aug 28, 2027");
    expect(coming({ date: "2027-01-10", dateNote: "Jan 9 or 10" }, "2026-12-28")).toBe("Jan 9 or 10, 2027");
    expect(coming({ date: "2027-08-28" }, "2027-01-02")).toBe("Sat, Aug 28");
  });
  it("turns Seattle's time into a moment, winter and summer", () => {
    expect(startOf({ date: "2026-12-28", time: "7:00 PM" })).toBe("2026-12-29T03:00:00Z");
    expect(startOf({ date: "2027-07-04", time: "12:10 PM" })).toBe("2027-07-04T19:10:00Z");
    expect(startOf({ date: "2027-03-14", time: "1:00 PM" })).toBe("2027-03-14T20:00:00Z"); // The clocks changed that night.
    expect(startOf({ date: "2027-01-10" })).toBeUndefined();
  });
});

it("says a four-figure record plainly, and leaves the others alone", () => {
  expect(
    plainRecord({ record: "4–0–0–2", recordText: "4 wins, 0 overtime wins, 0 overtime losses, 2 losses" }),
  ).toBe("4 wins, 2 losses");
  expect(plainRecord({ record: "10–5", recordText: "10 wins, 5 losses" })).toBeNull();
});

it("marks news of the last seven days, not dates to come", () => {
  const on = (date: string) => isNew({ date }, "2026-12-28");
  expect(["2026-12-28", "2026-12-22", "2026-12-21", "2027-01-03"].map(on)).toEqual([
    true,
    true,
    false,
    false,
  ]);
});
it("names what the emblem shows", () => {
  expect([artName({ kind: "puck", text: "70" }), artName({ kind: "apple" })]).toEqual(["70", "an apple"]);
});
