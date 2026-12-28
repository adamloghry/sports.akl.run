// The team list: who is on the page, in what order, and where each number is read.
// To add, drop or move a team, edit PARTS (the page) and FEEDS (the refresh).
import { nfl, nhl, type OpenLeague, pwhl } from "./open/leagues.ts";
import type { Game } from "./types.ts";
import type { Years } from "./wiki/dates.ts";
import { collegeLog, mlbLog, nflLog, nhlLog, pwhlLog, soccerLog, wnbaLog } from "./wiki/logs.ts";

export type League = "nfl" | "mlb" | "nhl" | "mls" | "nwsl" | "wnba" | "pwhl" | "cfb" | "cbb";

export interface Feed {
  /** Names data/teams/<id>.json. */
  id: string;
  league: League;
  /** An open data file to read first. Wikipedia is then the backup and the second opinion. */
  open?: OpenLeague;
  /** The team's name in the standings table. */
  tableName: string;
  /** The Wikipedia page for a season label: "2026" or "2026–27". */
  page: (season: string) => string;
  /** How this league's seasons are named; soccer is moving from one form to the other in 2027. */
  seasons: "year" | "split" | "either";
  /** A "2026" season whose last games fall in January 2027. */
  crossesNewYear?: boolean;
  /** Headings the finished and coming games sit under. */
  logUnder: RegExp;
  log: (section: string, years: Years) => Game[];
  /** Where the standings are: a section of the season page, or a template that it shows. */
  table: { heading: RegExp } | { template: RegExp };
  /** "NFC West": goes after the place, "2nd in NFC West". */
  group: string;
  value: { label: string; cell: "pts" | "gb" | "pct" };
}

const huskies = (sport: string) => (s: string) => `${s} Washington Huskies ${sport} team`;
const bigTen = {
  tableName: "Washington",
  group: "Big Ten",
  log: collegeLog,
  value: { label: "Pct", cell: "pct" },
} as const;

export const FEEDS: Feed[] = [
  {
    id: "seahawks",
    league: "nfl",
    open: nfl,
    tableName: "Seattle Seahawks",
    page: (s) => `${s} Seattle Seahawks season`,
    seasons: "year",
    crossesNewYear: true,
    logUnder: /^(Schedule|Regular season|Postseason)$/,
    log: nflLog,
    table: { heading: /^Division$/ },
    group: "NFC West",
    value: { label: "Pct", cell: "pct" },
  },
  {
    id: "storm",
    league: "wnba",
    tableName: "Seattle Storm",
    page: (s) => `${s} Seattle Storm season`,
    seasons: "year",
    logUnder: /^(Regular season|Playoffs)$/,
    log: wnbaLog,
    table: { heading: /^Standings$/ },
    group: "the WNBA",
    value: { label: "GB", cell: "gb" },
  },
  {
    id: "kraken",
    league: "nhl",
    open: nhl,
    tableName: "Seattle Kraken",
    page: (s) => `${s} Seattle Kraken season`,
    seasons: "split",
    logUnder: /^(Regular season|Playoffs)$/,
    log: nhlLog,
    table: { heading: /^Divisional standings$/ },
    group: "the Pacific",
    value: { label: "Pts", cell: "pts" },
  },
  {
    id: "mariners",
    league: "mlb",
    tableName: "Seattle Mariners",
    page: (s) => `${s} Seattle Mariners season`,
    seasons: "year",
    logUnder: /^(Game log|Postseason game log)$/,
    log: mlbLog,
    table: { heading: /^American League West$/ },
    group: "AL West",
    value: { label: "GB", cell: "gb" },
  },
  {
    ...bigTen,
    id: "uw-football",
    league: "cfb",
    page: huskies("football"),
    seasons: "year",
    crossesNewYear: true,
    logUnder: /^Schedule$/,
    table: { template: /^\d{4} Big Ten Conference football standings$/ },
  },
  {
    ...bigTen,
    id: "uw-men",
    league: "cbb",
    page: huskies("men's basketball"),
    seasons: "split",
    logUnder: /^Schedule and results$/,
    table: { template: /^\d{4}–\d{2} Big Ten (?:Conference )?men's basketball standings$/ },
  },
  {
    ...bigTen,
    id: "uw-women",
    league: "cbb",
    page: huskies("women's basketball"),
    seasons: "split",
    logUnder: /^Schedule and results$/,
    table: { template: /^\d{4}–\d{2} Big Ten (?:Conference )?women's basketball standings$/ },
  },
  {
    id: "sounders",
    league: "mls",
    tableName: "Seattle Sounders FC",
    page: (s) => `${s} Seattle Sounders FC season`,
    seasons: "either",
    logUnder: /^(Regular season|MLS Cup Playoffs)$/i,
    log: soccerLog,
    table: { heading: /^League tables$/ },
    group: "the West",
    value: { label: "Pts", cell: "pts" },
  },
  {
    id: "torrent",
    league: "pwhl",
    open: pwhl,
    tableName: "Seattle Torrent",
    page: (s) => `${s} Seattle Torrent season`,
    seasons: "split",
    logUnder: /^(Regular season|Playoffs)$/,
    log: pwhlLog,
    table: { heading: /^Conference standings$/i },
    group: "the West",
    value: { label: "Pts", cell: "pts" },
  },
  {
    id: "reign",
    league: "nwsl",
    tableName: "Seattle Reign FC",
    page: (s) => `${s} Seattle Reign FC season`,
    seasons: "either",
    logUnder: /^(Matches|Playoffs)$/,
    log: soccerLog,
    table: { heading: /^Regular season standings$/ },
    group: "the NWSL",
    value: { label: "Pts", cell: "pts" },
  },
];

/** The nine parts of the page, in order. Each has its own look in src/styles/parts/. */
export const PARTS = [
  { id: "seahawks", name: "Seahawks", league: "NFL", home: "Lumen Field" },
  { id: "storm", name: "Storm", league: "WNBA", home: "Climate Pledge Arena" },
  { id: "kraken", name: "Kraken", league: "NHL", home: "Climate Pledge Arena" },
  { id: "mariners", name: "Mariners", league: "MLB", home: "T-Mobile Park" },
  { id: "huskies", name: "Huskies", league: "University of Washington", home: "Montlake" },
  { id: "sounders", name: "Sounders", league: "MLS", home: "Lumen Field" },
  { id: "torrent", name: "Torrent", league: "PWHL", home: "Climate Pledge Arena" },
  { id: "sonics", name: "SuperSonics", league: "NBA, 1967 to 2008", home: "" },
  { id: "reign", name: "Reign", league: "NWSL", home: "Lumen Field" },
] as const;

export type PartId = (typeof PARTS)[number]["id"];
