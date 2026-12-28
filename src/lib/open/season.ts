// One feed from a league's open season file. The table is worked out from the games themselves, so
// the record and the results cannot disagree.
import {
  around,
  count,
  daysBefore,
  LATE_DAYS,
  nextOrOpen,
  ordinal,
  type Part,
  RECENT,
  recordFrom,
  resultOf,
  settle,
  streakOf,
} from "../season.ts";
import type { Feed } from "../teams.ts";
import type { Game, TeamData } from "../types.ts";
import { pacificDate } from "../wiki/dates.ts";
import type { OpenClient } from "./client.ts";
import type { LeagueGame } from "./leagues.ts";

const ORDER: Partial<Record<Feed["league"], Part[]>> = {
  nfl: ["w", "l", "d"],
  nhl: ["w", "l", "otl"],
  pwhl: ["w", "otw", "otl", "l"],
};

type Tally = Record<Part, number>;
const zero = (): Tally => ({ w: 0, otw: 0, otl: 0, l: 0, d: 0 });

export function tally(feed: Feed, games: LeagueGame[]): Map<string, Tally> {
  const out = new Map<string, Tally>();
  const hockey = feed.league !== "nfl";
  for (const g of games) {
    if (g.playoff || g.homeScore === null || g.awayScore === null) continue;
    for (const [team, us, them] of [
      [g.home, g.homeScore, g.awayScore],
      [g.away, g.awayScore, g.homeScore],
    ] as const) {
      const t = out.get(team) ?? zero();
      const r = resultOf(us, them, g.extra, hockey);
      // Only the PWHL counts overtime wins apart.
      t[r === "W" && g.extra && feed.league === "pwhl" ? "otw" : (r.toLowerCase() as Part)]++;
      out.set(team, t);
    }
  }
  return out;
}

const played = (t: Tally) => t.w + t.otw + t.otl + t.l + t.d;
const points: Partial<Record<Feed["league"], (t: Tally) => number>> = {
  nhl: (t) => 2 * t.w + t.otl,
  pwhl: (t) => 3 * t.w + 2 * t.otw + t.otl,
};

export async function readOpen(feed: Feed, client: OpenClient, now: Date): Promise<TeamData> {
  const league = feed.open;
  if (!league) throw new Error("no open file for this league");
  const today = pacificDate(now);
  const { games, sources } = await league.read(client, Number(today.slice(0, 4)));
  const full = (code: string) => league.names?.[code] ?? code;

  const mine = games
    .filter((g) => g.home === league.us || g.away === league.us)
    .map((g): Game & { season: string } => {
      const isHome = g.home === league.us;
      const [us, them] = isHome ? [g.homeScore, g.awayScore] : [g.awayScore, g.homeScore];
      return {
        season: g.season,
        date: g.date,
        dateNote: g.dateNote,
        opponent: full(isHome ? g.away : g.home),
        venue: isHome ? "home" : "away",
        time: g.time,
        us,
        them,
        result: us === null || them === null ? null : resultOf(us, them, g.extra, feed.league !== "nfl"),
        extra: us === null ? undefined : g.extra,
        playoff: g.playoff || undefined,
        note: g.round,
      };
    })
    .map((g) => ({ ...settle(g), season: g.season }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const finished = mine.filter((g) => g.result !== null && g.date <= today);
  const season = finished.at(-1)?.season;
  if (!season) throw new Error("no finished game in the open file");
  const strip = ({ season: _, ...g }: Game & { season: string }): Game => g;
  const current = finished.filter((g) => g.season === season).map(strip);

  const all = tally(
    feed,
    games.filter((g) => g.season === season),
  );
  const pts = points[feed.league];
  // By points or winning percentage. Hockey teams level on points rank by fewer games played.
  const rank = (t: Tally) => (pts ? pts(t) - played(t) / 1000 : (t.w + t.d / 2) / Math.max(1, played(t)));
  const rows = Object.entries(league.group)
    .map(([code, team]) => ({ code, team, t: all.get(code) ?? zero() }))
    .sort((a, b) => rank(b.t) - rank(a.t) || b.t.w - a.t.w || (a.team < b.team ? -1 : 1));
  const us = rows.find((r) => r.code === league.us);
  if (!us) throw new Error("Seattle is not in its own division");
  const place = (t: Tally) => 1 + rows.filter((r) => rank(r.t) > rank(t)).length;
  const level = rows.filter((r) => rank(r.t) === rank(us.t)).length;
  const order = ORDER[feed.league]!;
  const pct = (t: Tally) => rank(t).toFixed(3).replace(/^0/, "");

  const awaiting = mine
    .filter((g) => g.result === null && g.date < today && g.date >= daysBefore(today, LATE_DAYS))
    .map(strip);

  const data: TeamData = {
    id: feed.id,
    season,
    standing: {
      ...recordFrom(feed, order, (k) => us.t[k]),
      // The leagues break ties by rules of their own, so level teams share a place here.
      place: `${level > 1 ? "Tied " : ""}${ordinal(place(us.t))} in ${feed.group}`,
      detail: pts ? count(pts(us.t), "point") : undefined,
    },
    streak: streakOf(current),
    recent: current.slice(-RECENT),
    next: nextOrOpen(mine.filter((g) => g.result === null && g.date >= today).map(strip)[0] ?? null),
    done:
      !awaiting.length && !mine.some((g) => g.season === season && g.result === null && g.date >= today)
        ? true
        : undefined,
    awaiting,
    table: {
      caption: `${feed.group.replace(/^the /, "")} standings, ${season}`,
      valueLabel: feed.value.label,
      rows: around(
        rows.map((r) => ({
          pos: String(place(r.t)),
          team: r.team,
          record: recordFrom(feed, order, (k) => r.t[k]).record,
          value: pts ? String(pts(r.t)) : pct(r.t),
          us: r === us,
        })),
      ),
    },
    sources,
  };
  return JSON.parse(JSON.stringify(data)) as TeamData;
}
