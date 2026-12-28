// The shape of data/*.json: what scripts/update.ts writes and the pages read.

/** W win, L loss in regulation, OTL overtime or shootout loss (a point in hockey), D draw or tie. */
export type Result = "W" | "L" | "OTL" | "D";

export interface Game {
  /** YYYY-MM-DD in Pacific time. */
  date: string;
  opponent: string;
  venue: "home" | "away" | "neutral";
  /** Seattle's score first. Null until the game is final. */
  us: number | null;
  them: number | null;
  result: Result | null;
  /** "OT", "2OT", "SO", or the innings of an extra-innings game ("10"). */
  extra?: string;
  /** Penalty shootout, Seattle's kicks first ("2–4"). */
  pens?: string;
  /** Kickoff in Pacific time ("5:15 PM"), when the source gives one. */
  time?: string;
  /** A playoff or bowl name. */
  note?: string;
}

export interface TableRow {
  pos: string;
  team: string;
  record: string;
  /** Points, games behind or winning percentage, by league. */
  value: string;
  us: boolean;
}

/** Where a number came from: one revision of one Wikipedia page. */
export interface Source {
  title: string;
  url: string;
  revision: number;
  /** When that revision was saved (ISO 8601, UTC). */
  edited: string;
}

export interface Standing {
  /** "10–5", in the league's own order (see recordParts). */
  record: string;
  /** The same record spelled out: "10 wins, 5 losses". */
  recordText: string;
  gamesPlayed: number;
  /** "2nd in NFC West". */
  place: string;
  /** "37 points", "5 games back". */
  detail?: string;
}

/** One team in one league: a whole part of the page, or one of the three Husky rows. */
export interface TeamData {
  id: string;
  /** "2026" or "2026–27". */
  season: string;
  /** true when every game of the season on record has been played. */
  complete: boolean;
  standing: Standing;
  /** National ranking, college only: "No. 19 AP". */
  ranking?: string;
  /** "W4": the current run of results. */
  streak: string;
  /** The last ten finished games, oldest first. */
  recent: Game[];
  next: Game | null;
  /** Games whose day has passed with no score on the source yet. */
  awaiting: Game[];
  table: { caption: string; valueLabel: string; rows: TableRow[] } | null;
  sources: Source[];
}

/** data/status.json: how the last refresh went, feed by feed. */
export interface Status {
  /** The last refresh that ran to the end (ISO 8601, UTC). */
  checked: string;
  feeds: Record<
    string,
    {
      ok: boolean;
      /** When this feed was last read in full. The data shown is from then. */
      lastGood: string;
      /** Why the latest read failed, in a few plain words. */
      problem?: string;
    }
  >;
}
