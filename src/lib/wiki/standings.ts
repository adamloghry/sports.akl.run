// Standings, from the HTML that Wikipedia renders for a table. One reader covers every league:
// it finds the header row, then goes by the column names.

export interface StandingRow {
  pos: number;
  team: string;
  /** Cells by column name (see NAMES); college tables have a second set, prefixed "all". */
  cells: Record<string, string>;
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
    const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
      [...r[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => textOf(c[1])),
    );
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
    const out: StandingRow[] = [];
    for (const row of rows.slice(at + 1)) {
      const cells: Record<string, string> = {};
      columns.forEach((c, i) => {
        if (c && row[i] !== undefined) cells[c] = row[i];
      });
      const team = teamName(row[teamAt] ?? "");
      // Separator rows are empty, and footers span the table.
      if (!team || !/^\d+$/.test(cells.w ?? "") || !/^\d+$/.test(cells.l ?? "")) continue;
      out.push({ pos: Number(cells.pos) || out.length + 1, team, cells });
    }
    if (out.length) return out;
  }
  return [];
}

/** "x – Seattle Storm", "No. 9 Indiana y$^" and "Arizona Cardinals †" without the marks. */
function teamName(s: string): string {
  return s
    .replace(/^[a-z*]{1,3}\s*[–—-]\s*/, "")
    .replace(/^No\. \d+\s+/, "")
    .replace(/\s+[a-z]?[$^†‡*]+$/, "")
    .replace(/\s+[xyz]$/, "")
    .trim();
}
