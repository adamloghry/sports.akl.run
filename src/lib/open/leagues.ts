// The leagues with an open season file: where it is, and how its rows read.
import { parseTime } from "../wiki/dates.ts";
import type { Source } from "../types.ts";
import type { OpenClient } from "./client.ts";
import { parseCsv } from "./csv.ts";

/** One game between any two teams of the league. */
export interface LeagueGame {
  /** Label of its season: "2026" or "2026–27". */
  season: string;
  date: string;
  /** Pacific, when it is set. */
  time?: string;
  /** Both days, when the league has not picked one: "Jan 9 or 10". */
  dateNote?: string;
  home: string;
  away: string;
  /** Null until final. */
  homeScore: number | null;
  awayScore: number | null;
  /** "OT" or "SO". */
  extra?: string;
  playoff: boolean;
  /** The playoff round, when the file names it. */
  round?: string;
}

export interface OpenLeague {
  /** Seattle's name in the file. */
  us: string;
  /** The division or conference: name in the file, and in full for the table. */
  group: Record<string, string>;
  /** Longer opponent names, where the file has only codes. */
  names?: Record<string, string>;
  read(client: OpenClient, year: number): Promise<{ games: LeagueGame[]; sources: Source[] }>;
}

const RELEASES = "https://github.com/sportsdataverse/sportsdataverse-data/releases";
const number = (s: string) => (/^\d+$/.test(s) ? Number(s) : null);
const split = (endYear: number) => `${endYear - 1}–${String(endYear % 100).padStart(2, "0")}`;
const pacific = (iso: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "numeric",
    minute: "2-digit",
  })
    .format(new Date(iso))
    .replace(/\u202f/g, " ");

const NFL_NAMES: Record<string, string> = {
  ARI: "Arizona Cardinals",
  ATL: "Atlanta Falcons",
  BAL: "Baltimore Ravens",
  BUF: "Buffalo Bills",
  CAR: "Carolina Panthers",
  CHI: "Chicago Bears",
  CIN: "Cincinnati Bengals",
  CLE: "Cleveland Browns",
  DAL: "Dallas Cowboys",
  DEN: "Denver Broncos",
  DET: "Detroit Lions",
  GB: "Green Bay Packers",
  HOU: "Houston Texans",
  IND: "Indianapolis Colts",
  JAX: "Jacksonville Jaguars",
  KC: "Kansas City Chiefs",
  LA: "Los Angeles Rams",
  LAC: "Los Angeles Chargers",
  LV: "Las Vegas Raiders",
  MIA: "Miami Dolphins",
  MIN: "Minnesota Vikings",
  NE: "New England Patriots",
  NO: "New Orleans Saints",
  NYG: "New York Giants",
  NYJ: "New York Jets",
  PHI: "Philadelphia Eagles",
  PIT: "Pittsburgh Steelers",
  SEA: "Seattle Seahawks",
  SF: "San Francisco 49ers",
  TB: "Tampa Bay Buccaneers",
  TEN: "Tennessee Titans",
  WAS: "Washington Commanders",
};

const NFL_ROUNDS: Record<string, string> = {
  WC: "Wild card",
  DIV: "Divisional round",
  CON: "NFC Championship Game",
  SB: "Super Bowl",
};

/** nflverse: every NFL game since 1999 in one file, rebuilt within minutes on game days. */
export const nfl: OpenLeague = {
  us: "SEA",
  names: NFL_NAMES,
  group: Object.fromEntries(["ARI", "LA", "SEA", "SF"].map((t) => [t, NFL_NAMES[t]])),
  async read(client, year) {
    const file = await client.file(
      "https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv",
    );
    if (!file) throw new Error("nflverse has no games file");
    const rows = parseCsv(file.text).filter((r) => Number(r.season) >= year - 1);
    // Until the league sets the last week, every game of it sits at 1 PM Eastern on the Sunday.
    const lastWeek = (season: string) => {
      const week = rows.filter((r) => r.season === season && r.week === "18" && r.game_type === "REG");
      return week.length > 0 && week.every((r) => r.gametime === "13:00" && r.gameday === week[0].gameday);
    };
    const open = new Map([...new Set(rows.map((r) => r.season))].map((s) => [s, lastWeek(s)]));
    const games = rows.map((r): LeagueGame => {
      const unset = r.week === "18" && r.game_type === "REG" && open.get(r.season) === true;
      const day = Number(r.gameday.slice(8));
      const [h, m] = r.gametime.split(":").map(Number);
      const hour = h - 3;
      return {
        season: r.season,
        date: r.gameday,
        dateNote: unset ? `Jan ${day - 1} or ${day}` : undefined,
        time:
          unset || !(hour >= 0)
            ? undefined
            : `${hour % 12 || 12}:${String(m).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`,
        home: r.home_team,
        away: r.away_team,
        homeScore: number(r.home_score),
        awayScore: number(r.away_score),
        extra: r.overtime === "1" ? "OT" : undefined,
        playoff: r.game_type !== "REG",
        round: NFL_ROUNDS[r.game_type],
      };
    });
    return {
      games,
      sources: [
        {
          title: "NFL games",
          publisher: "nflverse",
          url: "https://github.com/nflverse/nflverse-data/releases/tag/schedules",
          edited: file.modified,
        },
      ],
    };
  },
};

/** SportsDataverse's NHL schedule. Overtime is in a second file: any game with a fourth period. */
export const nhl: OpenLeague = {
  us: "Seattle Kraken",
  group: Object.fromEntries(
    [
      "Anaheim Ducks",
      "Calgary Flames",
      "Edmonton Oilers",
      "Los Angeles Kings",
      "San Jose Sharks",
      "Seattle Kraken",
      "Vancouver Canucks",
      "Vegas Golden Knights",
    ].map((t) => [t, t]),
  ),
  async read(client, year) {
    const games: LeagueGame[] = [];
    let edited = "";
    for (const end of [year + 1, year]) {
      const file = await client.file(`${RELEASES}/download/nhl_schedules/nhl_schedule_${end}.csv`);
      if (!file) continue;
      const periods = await client.file(
        `${RELEASES}/download/nhl_shots_by_period/shots_by_period_${end}.csv`,
      );
      const last = new Map<string, string>();
      for (const p of parseCsv(periods?.text ?? ""))
        if (Number(p.period) > 3) last.set(p.game_id, p.period_type);
      const rows = parseCsv(file.text).filter((r) => r.game_type === "R" || r.game_type === "P");
      const done = rows.filter((r) => /^(OFF|FINAL)$/.test(r.game_state));
      // A one-goal game is often an overtime game. None at all means that the second file is missing.
      if (done.length > 100 && !last.size) throw new Error("no overtime data for the NHL");
      for (const r of rows) {
        const final = /^(OFF|FINAL)$/.test(r.game_state);
        const kind = last.get(r.game_id);
        games.push({
          season: split(end),
          date: r.game_date,
          time: final || !r.game_time ? undefined : pacific(r.game_time),
          home: r.home_team_name,
          away: r.away_team_name,
          homeScore: final ? number(r.home_score) : null,
          awayScore: final ? number(r.away_score) : null,
          extra: kind === "SO" ? "SO" : kind ? "OT" : undefined,
          playoff: r.game_type === "P",
        });
      }
      edited ||= file.modified;
      if (done.some((r) => r.home_team_name === this.us || r.away_team_name === this.us)) break;
    }
    if (!games.length) throw new Error("no NHL season file");
    return {
      games,
      sources: [
        { title: "NHL schedule", publisher: "SportsDataverse", url: `${RELEASES}/tag/nhl_schedules`, edited },
      ],
    };
  },
};

/** SportsDataverse's PWHL schedule. Dates come as "Thu, Dec 31", with no year. */
export const pwhl: OpenLeague = {
  us: "Seattle",
  group: {
    Detroit: "Detroit Clutch",
    Minnesota: "Minnesota Frost",
    "San Jose": "San Jose Sea Lions",
    Seattle: "Seattle Torrent",
    Vancouver: "Vancouver Goldeneyes",
    Vegas: "Vegas Vanguards",
  },
  async read(client, year) {
    const games: LeagueGame[] = [];
    let edited = "";
    for (const end of [year + 1, year]) {
      const file = await client.file(`${RELEASES}/download/pwhl_schedules/pwhl_schedule_${end}.csv`);
      if (!file) continue;
      let ours = false;
      for (const r of parseCsv(file.text)) {
        if (/pre|exhib/i.test(r.game_type)) continue;
        const m = /^\w{3}, (\w{3}) (\d{1,2})$/.exec(r.game_date);
        const month = m ? "JanFebMarAprMayJunJulAugSepOctNovDec".indexOf(m[1]) / 3 + 1 : 0;
        if (!m || !Number.isInteger(month) || month < 1) continue;
        const on = `${month >= 7 ? end - 1 : end}-${String(month).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
        const final = /^Final(?: (OT|SO))?\b/.exec(r.game_status);
        ours ||= final !== null && (r.home_team === this.us || r.away_team === this.us);
        games.push({
          season: split(end),
          date: on,
          time: final ? undefined : parseTime(r.game_status),
          home: r.home_team,
          away: r.away_team,
          homeScore: final ? number(r.home_score) : null,
          awayScore: final ? number(r.away_score) : null,
          extra: final?.[1],
          playoff: r.game_type !== "regular",
        });
      }
      edited ||= file.modified;
      if (ours) break;
    }
    if (!games.length) throw new Error("no PWHL season file");
    return {
      games,
      sources: [
        {
          title: "PWHL schedule",
          publisher: "SportsDataverse",
          url: `${RELEASES}/tag/pwhl_schedules`,
          edited,
        },
      ],
    };
  },
};
