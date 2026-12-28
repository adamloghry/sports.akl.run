// Game logs: one reader for each way the season pages write them. Each returns every game it can
// read, finished or not, in page order. A row it cannot read is skipped, never guessed at.
import type { Game } from "../types.ts";
import { resultOf } from "../season.ts";
import { parseDate, parseTime, type Years } from "./dates.ts";
import { plain, tableRows, templates } from "./text.ts";

/** "13–10", "2−0" and "1-5" all occur. */
const SCORE = /(\d{1,3})\s*[–−—-]\s*(\d{1,3})/;

/** A game called off. The makeup game has a row of its own. */
const OFF = /\b(ppd|postponed|cancell?ed|suspended|if necessary)\b/i;

/** "January 9/10": the league has not picked the day. */
function eitherDay(cell: string): string | undefined {
  const m = /^([A-Z][a-z]{2})[a-z]* (\d{1,2})\/(\d{1,2})$/.exec(cell);
  return m ? `${m[1]} ${m[2]} or ${m[3]}` : undefined;
}

function away(cell: string): { venue: Game["venue"]; opponent: string } {
  const m = /^(@|at|vs\.?)\s+(.*)$/i.exec(cell);
  // A playoff opponent carries its seed: "Green Bay Packers (2)".
  const name = (m ? m[2] : cell).replace(/\s*\([A-Z]?\d+\)$/, "");
  return { venue: !m ? "home" : /^v/i.test(m[1]) ? "neutral" : "away", opponent: name };
}

/** Rows whose cells include a date, as [text cells from the date on]. */
function datedRows(section: string, years: Years): { date: string; cells: string[] }[] {
  const out: { date: string; cells: string[] }[] = [];
  for (const row of tableRows(section)) {
    const cells = row.map(plain);
    const at = cells.slice(0, 3).findIndex((c) => parseDate(c, years) !== null);
    if (at === -1 || cells.length < at + 3 || cells.some((c) => OFF.test(c))) continue;
    out.push({ date: parseDate(cells[at], years)!, cells: cells.slice(at) });
  }
  return out;
}

const unplayed = { us: null, them: null, result: null } as const;

/**
 * NFL: Date, Time (PT), Opponent, Result ("W 13–10 (OT)", Seattle's score first).
 * A `W`/`L` that disagrees with the score means the row is half edited, so it is skipped.
 */
export function nflLog(section: string, years: Years): Game[] {
  return datedRows(section, years).flatMap(({ date, cells }): Game[] => {
    const [, time, who, outcome = ""] = cells;
    const base = { date, dateNote: eitherDay(cells[0]), ...away(who), time: parseTime(time, "P") };
    const m = SCORE.exec(outcome);
    if (!m) return [{ ...base, ...unplayed }];
    const [us, them] = [Number(m[1]), Number(m[2])];
    const extra = /\((\d?OT)\)/.exec(outcome)?.[1];
    const result = resultOf(us, them, extra, false);
    const said = /^([WLT])\b/.exec(outcome)?.[1];
    if (said && said !== (result === "D" ? "T" : result)) return [];
    return [{ ...base, us, them, result, extra }];
  });
}

/** NHL: Date, Visitor, Score (visitor–home), Home, OT. Seattle is one of the two names. */
export function nhlLog(section: string, years: Years): Game[] {
  return datedRows(section, years).flatMap(({ date, cells }): Game[] => {
    const [, visitor, score, home, ot = ""] = cells;
    const isHome = home === "Seattle";
    if (isHome === (visitor === "Seattle")) return [];
    const base = { date, opponent: isHome ? visitor : home, venue: isHome ? "home" : "away" } as const;
    const m = SCORE.exec(score);
    if (!m) return [{ ...base, ...unplayed }];
    const [v, h] = [Number(m[1]), Number(m[2])];
    const [us, them] = isHome ? [h, v] : [v, h];
    const extra = /^(OT|SO|\dOT)$/.exec(ot)?.[1];
    return [{ ...base, us, them, result: resultOf(us, them, extra, true), extra }];
  });
}

/** PWHL: Date, Opponent ("@" when away), Score (Seattle first), OT. */
export function pwhlLog(section: string, years: Years): Game[] {
  return datedRows(section, years).map(({ date, cells }): Game => {
    const [, who, score, ot = ""] = cells;
    const base = { date, ...away(who) };
    const m = SCORE.exec(score);
    if (!m) return { ...base, ...unplayed };
    const [us, them] = [Number(m[1]), Number(m[2])];
    const extra = /^(OT|SO|\dOT)$/.exec(ot)?.[1];
    return { ...base, us, them, result: resultOf(us, them, extra, true), extra };
  });
}

/** MLB: Date, Opponent ("@" when away), Score (Seattle first, extra innings in brackets). */
export function mlbLog(section: string, years: Years): Game[] {
  return datedRows(section, years).map(({ date, cells }): Game => {
    const [, who, score] = cells;
    const base = { date, ...away(who) };
    const m = SCORE.exec(score);
    if (!m) return { ...base, ...unplayed };
    const [us, them] = [Number(m[1]), Number(m[2])];
    return {
      ...base,
      us,
      them,
      result: resultOf(us, them, undefined, false),
      extra: /\((\d{1,2})\)/.exec(score)?.[1],
    };
  });
}

/** WNBA: Date, Opponent ("@" when away), Score ("L 110–112 (OT)", Seattle first). */
export function wnbaLog(section: string, years: Years): Game[] {
  return datedRows(section, years).map(({ date, cells }): Game => {
    const [, who, score] = cells;
    const base = { date, ...away(who) };
    const m = SCORE.exec(score);
    if (!m) return { ...base, ...unplayed };
    const [us, them] = [Number(m[1]), Number(m[2])];
    const extra = /\((\d?OT)\)/.exec(score)?.[1];
    return { ...base, us, them, result: resultOf(us, them, extra, false), extra };
  });
}

/** Soccer: one {{football box collapsible}} a match, home team first. */
export function soccerLog(section: string, years: Years): Game[] {
  return templates(section, /^foot ?ball ?box collapsible$/i).flatMap(({ params: p }): Game[] => {
    const date = parseDate(plain(p.date ?? ""), years);
    const home = plain(p.team1 ?? "");
    const visitor = plain(p.team2 ?? "");
    const isHome = /^Seattle/.test(home);
    if (!date || !home || !visitor || OFF.test(plain(p.score ?? "")) || isHome === /^Seattle/.test(visitor))
      return [];
    const round = plain(p.round ?? "");
    const base = {
      date,
      opponent: isHome ? visitor : home,
      venue: isHome ? ("home" as const) : ("away" as const),
      time: parseTime(plain(p.time ?? "")),
      // Regular-season rounds are numbers; a playoff round has a name.
      note: round && !/^\d/.test(round) ? round : undefined,
    };
    const m = SCORE.exec(plain(p.score ?? ""));
    if (!m) return [{ ...base, ...unplayed }];
    const flip = (x: RegExpExecArray) =>
      isHome ? [Number(x[1]), Number(x[2])] : [Number(x[2]), Number(x[1])];
    const [us, them] = flip(m);
    const k = SCORE.exec(plain(p.penaltyscore ?? ""));
    return [
      {
        ...base,
        us,
        them,
        result: resultOf(us, them, undefined, false),
        pens: k ? flip(k).join("–") : undefined,
      },
    ];
  });
}

/** College: one {{CFB schedule entry}} or {{CBB schedule entry}} a game, UW's score first. */
export function collegeLog(section: string, years: Years): Game[] {
  // Exhibitions sit under their own table heading and count for nothing.
  const from = section.search(/^!.*\|\s*Regular season/im);
  const body = from === -1 ? section : section.slice(from);
  return templates(body, /^C[FB]B schedule entry$/).flatMap(({ params: p }): Game[] => {
    const date = parseDate(plain(p.date ?? ""), years);
    const opponent = plain(p.opponent ?? "").replace(/\s*\(D(?:II|III)\)$/, "");
    // status: p postponed, c cancelled. The makeup game has its own entry.
    if (!date || !opponent || /^[pc]/i.test(p.status ?? "")) return [];
    const yes = (v?: string) => /^y/i.test(v ?? "");
    const rank = parseInt(p.opprank ?? "", 10);
    const base = {
      date,
      opponent: rank ? `No. ${rank} ${opponent}` : opponent,
      venue: yes(p.neutral) ? ("neutral" as const) : yes(p.away) ? ("away" as const) : ("home" as const),
      time: parseTime(plain(p.time ?? ""), "P"),
      note: /bowl|playoff|tournament|invitational|classic/i.test(p.gamename ?? "")
        ? plain(p.gamename)
        : undefined,
    };
    const m = SCORE.exec(plain(p.score ?? ""));
    if (!m) return [{ ...base, ...unplayed }];
    const [us, them] = [Number(m[1]), Number(m[2])];
    const extra = plain(p.overtime ?? "") || undefined;
    return [{ ...base, us, them, result: resultOf(us, them, extra, false), extra }];
  });
}
