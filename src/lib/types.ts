// The shape of data/*.json: what scripts/update.ts writes and the pages read.

/** W win, L loss in regulation, OTL overtime or shootout loss (a point in hockey), D draw or tie. */
export type Result = "W" | "L" | "OTL" | "D";

export interface Game {
  /** YYYY-MM-DD in Pacific time. */
  date: string;
  opponent: string;
  venue: "home" | "away" | "neutral";
  /** Both days, when the league has not picked one yet: "Jan 9 or 10". */
  dateNote?: string;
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
  /** After the regular season: not in the record. */
  playoff?: true;
}

export interface TableRow {
  pos: string;
  team: string;
  record: string;
  /** Points, games behind or winning percentage, by league. */
  value: string;
  us: boolean;
  /** In or out of the playoffs, when the league's standings on the source say so. */
  fate?: "in" | "out";
}

/** Where a number came from: one revision of one Wikipedia page, or one open data file. */
export interface Source {
  title: string;
  publisher: string;
  url: string;
  /** When that revision or file was saved (ISO 8601, UTC). Unknown for a shared standings table. */
  edited?: string;
}

export interface Standing {
  /** "10–5", in the league's own order. Regular season only, except in college. */
  record: string;
  /** The same record spelled out: "10 wins, 5 losses". */
  recordText: string;
  /** What the figures are, in order: "W–L–OTL". */
  recordKey: string;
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
  standing: Standing;
  /** Games in the standings minus results read, when a page is half updated. */
  gap?: number;
  /** National ranking, college only: "No. 19 AP". */
  ranking?: string;
  /** "W4": the current run of results. */
  streak: string;
  /** The last ten finished games, oldest first. */
  recent: Game[];
  next: Game | null;
  /** The source lists no more games of this season. */
  done?: true;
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
      /** Which source the numbers on the page are from. */
      via?: "open data" | "Wikipedia";
      /** The sources disagree, or the backup had to be used. The numbers are still good. */
      warning?: string;
    }
  >;
}
