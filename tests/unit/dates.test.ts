import { describe, expect, it } from "vitest";
import { pacificDate, parseDate, parseTime, seasonYears } from "../../src/lib/wiki/dates.ts";

describe("parseDate", () => {
  const split = [2026, 2027] as const;
  it.each([
    ["December 25", "2026-12-25"],
    ["January 3", "2027-01-03"],
    ["January 9/10", "2027-01-09"],
    ["November 14, 2026", "2026-11-14"],
    ["2026-03-15", "2026-03-15"],
  ])("reads %s", (text, date) => expect(parseDate(text, split)).toBe(date));
  it.each(["TBD", "February 30", "Bye", "", "13–10", "Smarch 4"])("refuses %s", (text) =>
    expect(parseDate(text, split)).toBeNull(),
  );
  it("keeps a one-year season in its year", () => {
    expect(parseDate("March 24", seasonYears("2027"))).toBe("2027-03-24");
  });
});

describe("parseTime", () => {
  it.each([
    ["5:15 p.m.", "5:15 PM"],
    ["12:30 p.m.", "12:30 PM"],
    ["7:00 pm PST", "7:00 PM"],
    ["6:00 p.m. CDT (UTC-5)", "4:00 PM"],
    ["7:50 p.m. MDT (UTC-6)", "6:50 PM"],
    ["12:30 pm ET", "9:30 AM"],
  ])("turns %s into Pacific time", (text, time) => expect(parseTime(text, "P")).toBe(time));
  it("gives no time rather than a wrong one", () => {
    expect(parseTime("TBD", "P")).toBeUndefined();
    expect(parseTime("7:00 pm")).toBeUndefined();
    expect(parseTime("1:00 a.m. EDT")).toBeUndefined();
  });
});

it("knows what day it is in Seattle", () => {
  expect(pacificDate(new Date("2026-12-29T07:59:00Z"))).toBe("2026-12-28");
  expect(pacificDate(new Date("2026-12-29T08:01:00Z"))).toBe("2026-12-29");
});
