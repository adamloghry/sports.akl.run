// The saved numbers, checked at build time: a missing or half-written file stops the build,
// so the last good deploy stays up.
import { readFileSync } from "node:fs";
import eventsJson from "../../data/events.json";
import factsJson from "../../data/facts.json";
import playoffsJson from "../../data/playoffs.json";
import sonicsJson from "../../data/sonics.json";
import statusJson from "../../data/status.json";
import {
  artFor,
  type Fact,
  factProblems,
  factsFor,
  gameFor,
  type NewsItem,
  newsFor,
  newsProblems,
} from "./news.ts";
import { endingOf, type Rule, ruleProblems, seasonOver } from "./playoffs.ts";
import { FEEDS } from "./teams.ts";
import type { Game, Status, TeamData } from "./types.ts";
import { pacificDate } from "./wiki/dates.ts";

const files = import.meta.glob<{ default: TeamData }>("../../data/teams/*.json", { eager: true });
const byId = new Map(Object.values(files).map((f) => [f.default.id, f.default]));

export const status = statusJson as Status;
export const sonics = sonicsJson;

/** The day of the last refresh in Seattle. What the page calls today, so that a build can be repeated. */
export const today = pacificDate(new Date(status.checked));

export const facts = factsJson as { checked: string; teams: Record<string, Fact[]> };

// For a private preview, DRAFTS names a file with the whole proposed list. It stands in for events.json,
// and every item in it that is not approved is labeled on the page.
const draftFile = process.env.DRAFTS;
export const drafts: NewsItem[] = draftFile ? JSON.parse(readFileSync(draftFile, "utf8")).items : [];
export const events = (eventsJson as { items: NewsItem[] }).items;
const news = draftFile ? drafts : events;

export const playoffs = playoffsJson as { checked: string; seasons: Rule[] };

const wrong = [
  ...ruleProblems(
    playoffs.seasons,
    FEEDS.map((f) => f.id),
  ).map((p) => `playoffs.json: ${p}`),
  ...newsProblems(events).map((p) => `events.json: ${p}`),
  ...newsProblems(news, { drafts: true }).map((p) => `news: ${p}`),
  ...factProblems(facts.teams).map((p) => `facts.json: ${p}`),
];
if (wrong.length) throw new Error([...new Set(wrong)].join("\n"));

export const newsOf = (part: string) => newsFor(news, part, today);
export const artOf = (part: string) => artFor(news, part, today);
export const factsOf = (part: string) => factsFor(facts.teams, part, today);
/** The score source knows best. News fills in only where it lists no game to come. */
export const nextOf = (t: TeamData): Game | null =>
  t.next && t.next.date >= today
    ? t.next
    : ((g) => (g ? { ...g, us: null, them: null, result: null } : null))(gameFor(news, t.id, today));

export const ruleOf = (t: TeamData) => playoffs.seasons.find((r) => r.feed === t.id && r.season === t.season);
/** Null while the season runs. Then how it ended, or an empty string when no source says. */
export const endOf = (t: TeamData): string | null =>
  seasonOver(t, nextOf(t), today) ? (endingOf(t, ruleOf(t)) ?? "") : null;

export function team(id: string): TeamData {
  const data = byId.get(id);
  if (!data?.standing?.record || !data.recent?.length || !data.sources?.length)
    throw new Error(`data/teams/${id}.json is missing or incomplete`);
  return data;
}

for (const f of FEEDS) team(f.id);
