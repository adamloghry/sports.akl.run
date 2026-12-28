// Who makes the playoffs, and how a finished season ended. Three sources, none of them arithmetic:
// the marks in the league's own standings (in, out), each league's rule for the season
// (data/playoffs.json, kept by hand), and the round named on Seattle's last playoff game.
// Where they say nothing, the page says nothing.
import { daysBefore } from "./season.ts";
import type { Link } from "./news.ts";
import type { Game, TableRow, TeamData } from "./types.ts";

export interface Rule {
  feed: string;
  /** The rule holds for this season alone. A new season shows no line until someone reads its rule. */
  season: string;
  /** This many places of the table make the playoffs. */
  top: number;
  /** "the top 8" */
  places: string;
  /** Others can still get in from below the line. Without it, everyone below is out. */
  wild?: string;
  /** How the season ended, when neither the games nor the standings say so. */
  ending?: string;
  sources: Link[];
}

/** With no game to come on the source, a season that has been quiet for this long is over. */
const QUIET_DAYS = 21;
/** The next game is this far off only in another season. A break in the schedule lists its games. */
const NEXT_SEASON_DAYS = 30;

export function seasonOver(t: TeamData, next: Game | null, today: string): boolean {
  const last = t.recent.at(-1);
  if (!t.done || !last) return false;
  if (next && next.date > daysBefore(last.date, -NEXT_SEASON_DAYS)) return true;
  return last.date < daysBefore(today, QUIET_DAYS) || t.table?.rows.find((r) => r.us)?.fate === "out";
}

/** "Wild card" is a round, "MLS Cup" is a name: how each one reads in a sentence. */
function round(note: string): string {
  const name = note.replace(/[,:(].*$/, "").trim();
  if (/^wild ?card$/i.test(name)) return "wild card round";
  if (/^(wild ?card round|divisional round|(first|second|third) round|round (one|two|three))$/i.test(name))
    return name.toLowerCase();
  if (/^((conference )?(quarter|semi)?finals?|championship)$/i.test(name)) return name.toLowerCase();
  return name;
}
const IS_TITLE = /\bbowl$|\bcup( final)?$|^finals?$|^championship$/i;
const COLLEGE_ENDS = /bowl|tournament|playoff|championship/i;

/** "Lost in the wild card round", "Missed the playoffs", or nothing when no source says. */
export function endingOf(t: TeamData, rule?: Rule): string | null {
  const last = t.recent.at(-1);
  const college = t.id.startsWith("uw-");
  if (last?.note && (last.playoff || (college && COLLEGE_ENDS.test(last.note)))) {
    const at = round(last.note);
    if (last.result === "L") return `Lost in the ${at}`;
    if (last.result === "W" && IS_TITLE.test(at)) return `Won the ${at}`;
  }
  if (last?.playoff) return null;
  if (t.table?.rows.find((r) => r.us)?.fate === "out") return "Missed the playoffs";
  return rule?.ending ?? null;
}

export interface Shown extends TableRow {
  /** The playoff line runs above this row. */
  line?: true;
}

/** The table with its playoff line. Teams level on both sides of the line leave it out. */
export function withLine(rows: TableRow[], rule: Rule | undefined): Shown[] {
  if (!rule) return rows;
  const pos = rows.map((r) => Number(r.pos));
  const at = pos.findIndex((p) => p > rule.top);
  if (at < 1) return rows;
  const level = pos.filter((p) => p === pos[at - 1]).length;
  if (pos[at - 1] + level - 1 > rule.top) return rows;
  return rows.map((r, i) => (i === at ? { ...r, line: true } : r));
}

/** Everything wrong with data/playoffs.json. The build stops on any of it. */
export function ruleProblems(rules: Rule[], feeds: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of rules) {
    const say = (p: string) => out.push(`${r.feed} ${r.season}: ${p}`);
    if (!feeds.includes(r.feed)) say("no such feed");
    if (seen.has(`${r.feed} ${r.season}`)) say("twice in the file");
    seen.add(`${r.feed} ${r.season}`);
    if (!/^\d{4}(–\d{2})?$/.test(r.season)) say("not a season");
    if (!Number.isInteger(r.top) || r.top < 1 || !r.places) say("no places");
    if (
      !r.sources?.length ||
      r.sources.some((s) => !s.publisher || !s.title || !/^https:\/\/\S+$/.test(s.url))
    )
      say("a source is missing or incomplete");
  }
  return out;
}
