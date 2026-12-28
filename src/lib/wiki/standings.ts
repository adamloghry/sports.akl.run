// Standings, from the HTML that Wikipedia renders for a table. One reader covers every league:
// it finds the header row, then goes by the column names.

export interface StandingRow {
  pos: number;
  team: string;
  /** Cells by column name (see NAMES); college tables have a second set, prefixed "all". */
  cells: Record<string, string>;
  /** What the source's own mark says: in the playoffs, or out of them. */
  mark?: "in" | "out";
  /** The "Qualification" column: what this place leads to. Present only in tables that have one. */
  leadsTo?: string;
}

const NAMES: Record<string, string> = {
  "#": "pos",
  POS: "pos",
  GP: "gp",
  PLD: "gp",
  W: "w",
  L: "l",
  T: "d",
  D: "d",
  OTW: "otw",
  OTL: "otl",
  PCT: "pct",
  "PCT.": "pct",
  GB: "gb",
  PTS: "pts",
  STK: "stk",
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };

function textOf(html: string): string {
  return html
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<div class="navbar[\s\S]*?<\/div>/gi, "")
    .replace(/<sup\b[\s\S]*?<\/sup>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&(\w+);/g, (m, n: string) => ENTITIES[n] ?? m)
    .replace(/[\u200d\u00a0\s]+/g, " ")
    .trim();
}

/** The first table in `html` that has a W and an L column. */
export function parseStandings(html: string): StandingRow[] {
  for (const table of html.match(/<table\b[\s\S]*?<\/table>/gi) ?? []) {
    const raw = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
      [...r[1].matchAll(/<t[hd]\b([^>]*)>([\s\S]*?)<\/t[hd]>/gi)].map((c) => ({
        text: textOf(c[2]),
        span: Number(/rowspan="?(\d+)/i.exec(c[1])?.[1] ?? 1),
      })),
    );
    const rows = raw.map((r) => r.map((c) => c.text));
    const at = rows.findIndex((r) => r.includes("W") && r.includes("L"));
    if (at === -1) continue;
    const seen = new Set<string>();
    const columns = rows[at].map((h) => {
      const name = NAMES[h.toUpperCase()];
      if (!name) return "";
      // College tables give the conference record, then the overall one.
      if (seen.has(name)) return `all${name}`;
      seen.add(name);
      return name;
    });
    const teamAt = columns[0] === "pos" ? 1 : 0;
    // The last column says what each place leads to. One cell can span several rows.
    const leads = rows[at].findIndex((h) => /^Qualification/i.test(h));
    let held = { text: "", rows: 0 };
    const out: StandingRow[] = [];
    for (const [i, row] of rows.entries()) {
      if (i <= at) continue;
      const cell = leads < 0 ? undefined : raw[i][leads];
      if (cell) held = { text: cell.text, rows: cell.span };
      const leadsTo = held.rows-- > 0 ? held.text : "";
      const cells: Record<string, string> = {};
      columns.forEach((c, k) => {
        if (c && row[k] !== undefined) cells[c] = row[k];
      });
      const team = teamName(row[teamAt] ?? "");
      // Separator rows are empty, and footers span the table.
      if (!team || !/^\d+$/.test(cells.w ?? "") || !/^\d+$/.test(cells.l ?? "")) continue;
      out.push({
        pos: Number(cells.pos) || out.length + 1,
        team,
        cells,
        mark: markOf(row[teamAt] ?? ""),
        ...(leads < 0 ? {} : { leadsTo }),
      });
    }
    if (out.length) return out;
  }
  return [];
}

/** The letters that Wikipedia's tables put beside a team: "x – " and its kind before the name,
    "(Q)" after it. Letters with other meanings (c for a cup, † in one league) say nothing here. */
function markOf(s: string): StandingRow["mark"] {
  const before = /^([a-z*]{1,3})\s*[–—-]\s/.exec(s)?.[1] ?? "";
  const after = /\(([A-Z](?:, ?[A-Z])*)\)$/.exec(s)?.[1] ?? "";
  if (/e/.test(before) || /E/.test(after)) return "out";
  if (/[xyz]/.test(before) || /[QXYZ]/.test(after)) return "in";
  return undefined;
}

/** "x – Seattle Storm", "No. 9 Indiana y$^" and "Arizona Cardinals †" without the marks. */
function teamName(s: string): string {
  return s
    .replace(/^[a-z*]{1,3}\s*[–—-]\s*/, "")
    .replace(/^No\. \d+\s+/, "")
    .replace(/\s*\([A-Z](, ?[A-Z])*\)$/, "")
    .replace(/\s+[a-z]?[$^†‡*]+$/, "")
    .replace(/\s+[xyz]$/, "")
    .trim();
}
