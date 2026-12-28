// Two kinds of words that people choose, apart from the scores: news, which expires, and fun facts,
// which last. The refresh job never touches either file. README.md says how each one is kept.
import type { Game } from "./types.ts";
import { FEEDS, PARTS } from "./teams.ts";

export interface Link {
  publisher: string;
  title: string;
  url: string;
}

/** What an item can change in its team's emblem. The default drawing comes back when it expires. */
export const ART: Record<string, { parts?: string[]; text?: number; name?: string }> = {
  badge: { text: 3 },
  trophy: { name: "a trophy" },
  flag: { parts: ["seahawks"], text: 3 },
  puck: { parts: ["kraken", "torrent"], text: 3 },
  apple: { parts: ["huskies"], name: "an apple" },
  snow: { parts: ["sounders"], name: "snow" },
  dragon: { parts: ["reign"], name: "a dragon" },
  crown: { parts: ["mariners"], name: "a crown" },
  sign: { parts: ["sonics"], text: 8 },
};
export interface Art {
  kind: string;
  text?: string;
}

export interface NewsItem {
  id: string;
  part: string;
  text: string;
  /** The day it happened, or will happen. */
  date: string;
  /** The day someone last read the sources. */
  checked: string;
  /** The last day it is shown. */
  expires: string;
  /** The day the owner said yes. Without it an item is a draft and is never published. */
  approved?: string;
  sources: Link[];
  art?: Art;
  /** A next game that the score source does not list yet. */
  game?: Pick<Game, "date" | "opponent" | "venue" | "time"> & { feed: string };
}

export interface Fact {
  text: string;
  sources: Link[];
  /** For a fact that can change: it is hidden from this day until someone reads its source again. */
  recheck?: string;
}

export const PER_TEAM = 3;
export const LONGEST = 130;
/** News has to be read again at least this often, however far off its event is. */
export const FRESH_DAYS = 90;

const isDay = (s: unknown): s is string =>
  typeof s === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

function linkProblems(sources: Link[] | undefined): string[] {
  if (!sources?.length) return ["no source"];
  return sources.flatMap((s) => [
    ...(s.publisher && s.title ? [] : ["a source without a publisher or a title"]),
    ...(/^https:\/\/[\w.-]+\.\w+\/\S*$/.test(s.url ?? "") ? [] : [`not a web address: ${s.url}`]),
  ]);
}
const textProblems = (text: string | undefined) =>
  !text?.trim()
    ? ["no text"]
    : text.length > LONGEST
      ? [`${text.length} characters, more than ${LONGEST}`]
      : [];

/** Everything wrong with a list of news items. The build stops on any of it. */
export function newsProblems(items: NewsItem[], { drafts = false } = {}): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  const count: Record<string, number> = {};
  for (const n of items) {
    const say = (...p: string[]) => out.push(...p.map((x) => `${n.id ?? "an item"}: ${x}`));
    if (!n.id || ids.has(n.id)) say("needs an id of its own");
    ids.add(n.id);
    if (!PARTS.some((p) => p.id === n.part)) say(`no such team: ${n.part}`);
    count[n.part] = (count[n.part] ?? 0) + 1;
    say(...textProblems(n.text), ...linkProblems(n.sources));
    for (const k of ["date", "checked", "expires"] as const) if (!isDay(n[k])) say(`${k} is not a date`);
    if (days(n.checked, n.expires) < 0) say("expires before it was checked");
    if (days(n.checked, n.expires) > FRESH_DAYS)
      say(`expires more than ${FRESH_DAYS} days after it was checked`);
    if (!drafts && !isDay(n.approved)) say("not approved");
    if (n.art) {
      const a = Object.hasOwn(ART, n.art.kind) ? ART[n.art.kind] : undefined;
      if (!a) say(`no such drawing: ${n.art.kind}`);
      else if (a.parts && !a.parts.includes(n.part)) say(`${n.art.kind} is not drawn for ${n.part}`);
      else if (a.text ? !n.art.text || n.art.text.length > a.text : n.art.text)
        say(`${n.art.kind} takes ${a.text ? `1 to ${a.text} characters` : "no text"}`);
    }
    if (n.game && (!FEEDS.some((f) => f.id === n.game!.feed) || !isDay(n.game.date) || !n.game.opponent))
      say("its game is incomplete");
  }
  for (const [part, c] of Object.entries(count))
    if (c > PER_TEAM) out.push(`${part}: ${c} items, more than ${PER_TEAM}`);
  return out;
}

export function factProblems(teams: Record<string, Fact[]>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const { id } of PARTS) {
    const facts = teams[id] ?? [];
    if (facts.length < 10 || facts.length > 20) out.push(`${id}: ${facts.length} facts, not 10 to 20`);
    // One fact has to be left whatever the date.
    if (!facts.some((f) => !f.recheck)) out.push(`${id}: every fact can go out of date`);
    facts.forEach((f, i) => {
      const say = (...p: string[]) => out.push(...p.map((x) => `${id} fact ${i + 1}: ${x}`));
      say(...textProblems(f.text), ...linkProblems(f.sources));
      if (f.recheck !== undefined && !isDay(f.recheck)) say("recheck is not a date");
      if (seen.has(f.text)) say("twice in the file");
      seen.add(f.text);
    });
  }
  return out;
}

/** What a team's part shows today, in the file's order. */
export const newsFor = (items: NewsItem[], part: string, today: string) =>
  items.filter((n) => n.part === part && n.expires >= today).slice(0, PER_TEAM);

/** What the emblem shows because of an item, in words: "70", "an apple". */
export const artName = (a: Art) => a.text ?? ART[a.kind].name ?? "";

/** News of the last seven days. An item about a day to come is a date to keep, not something new. */
export const isNew = (n: Pick<NewsItem, "date">, today: string) => {
  const age = days(n.date, today);
  return age >= 0 && age < 7;
};

/** One change at a time: the first item with a drawing wins. */
export const artFor = (items: NewsItem[], part: string, today: string) =>
  newsFor(items, part, today).find((n) => n.art)?.art;

export const gameFor = (items: NewsItem[], feed: string, today: string) =>
  items.find((n) => n.game?.feed === feed && n.expires >= today && n.game.date >= today)?.game;

export const factsFor = (teams: Record<string, Fact[]>, part: string, today: string) =>
  (teams[part] ?? []).filter((f) => !f.recheck || f.recheck > today);
