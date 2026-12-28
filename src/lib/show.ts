// How numbers and dates read on the page.
import type { Game, Result, TeamData } from "./types.ts";

const MINUS = "−";

/** "Dec 25", or "Fri, Dec 25" with the weekday. The date is a calendar day, so no zone applies. */
export function day(date: string, weekday = false): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(weekday ? { weekday: "short" } : {}),
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** "Dec 28, 10:55 AM" in Seattle. */
export function moment(iso: string): string {
  if (!iso) return "an earlier refresh";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Los_Angeles",
  })
    .format(new Date(iso))
    .replace(/[\u202f ](?=[AP]M)/g, "\u00a0");
}

/** Keeps "7:00 PM" on one line. */
export const clock = (time: string) => time.replace(" ", "\u00a0");

/** Keeps a score in a sentence ("4–3") on one line, with a word joiner on each side of its dash. */
export const tight = (text: string) => text.replace(/(?<=\d)–(?=\d)/g, "\u2060–\u2060");

const VERSUS = { home: "vs", away: "at", neutral: "vs" } as const;
export const versus = (g: Game) => `${VERSUS[g.venue]} ${g.opponent}`;

export const WORD: Record<Result, string> = { W: "Win", L: "Loss", OTL: "Overtime loss", D: "Draw" };
export const LETTER: Record<Result, string> = { W: "W", L: "L", OTL: "OTL", D: "D" };

/** "20–13", "14–17 OT", "1–1 (2–4 pens)". Seattle's score comes first. */
export function score(g: Game): string {
  const extra = g.extra ? ` ${/^\d+$/.test(g.extra) ? `(${g.extra})` : g.extra}` : "";
  const pens = g.pens ? ` (${g.pens} pens)` : "";
  return `${g.us}–${g.them}${extra}${pens}`;
}

export const margin = (g: Game) => (g.us ?? 0) - (g.them ?? 0);
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `${MINUS}${-n}` : "0");

/** The score as a result list shows it. A game settled on penalties says who won them. */
export const finalText = (g: Game) => (g.pens ? `${g.us}–${g.them}, ${g.pens} on penalties` : score(g));

/** "W4" in words. `last` is the latest game, for the ways to lose that a letter hides. */
export function streakText(s: string, last?: Game): string {
  if (last?.pens) return `${last.result === "W" ? "Won" : "Lost"} the last one on penalties, ${last.pens}`;
  const n = Number(s.slice(1));
  const [one, many] = { W: ["Won the last one", "Won"], L: ["Lost the last one", "Lost"] }[s[0]] ?? [
    "Drew the last one",
    "Drew",
  ];
  return n > 1 ? `${many} ${n} in a row` : one;
}

/** "Last 10 games", or "6 games so far" early in a season. */
export const span = (n: number, of = "") => {
  const kind = of ? `${of} ` : "";
  return n >= 10 ? `Last ${n} ${kind}games` : `${n} ${kind}${n === 1 ? "game" : "games"} so far`;
};

/** Cups and friendlies are not read, so a soccer team's games are named for what they are. */
export const runKey = (t: TeamData) => (t.id === "sounders" || t.id === "reign" ? "league" : "");

/** A sentence that says what a run of games shows, for people who do not see the chart. */
export function runText(games: Game[], unit: string): string {
  const count = (r: Result) => games.filter((g) => g.result === r).length;
  const parts = (["W", "L", "OTL", "D"] as const)
    .filter((r) => count(r))
    .map((r) => {
      const n = count(r);
      const plural = r === "L" || r === "OTL" ? "es" : "s";
      return `${n} ${WORD[r].toLowerCase()}${n === 1 ? "" : plural}`;
    });
  const margins = games.map((g) => signed(margin(g))).join(", ");
  return `${span(games.length)}: ${parts.join(", ")}. Margin in ${unit}, oldest first: ${margins}.`;
}
