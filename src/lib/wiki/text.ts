// Small readers for MediaWiki markup. They know only what the season pages use, and return ""
// rather than guess when they meet something else.

/** Comments and references out: they hold sample rows and dates that are not data. */
export function clean(wikitext: string): string {
  return wikitext
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref\b[^>]*\/>/gi, "")
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, "");
}

/** The index just past the `}}` that closes the `{{` at `start`, or -1. */
function closeBraces(s: string, start: number): number {
  let depth = 0;
  for (let i = start; i < s.length - 1; i++) {
    if (s[i] === "{" && s[i + 1] === "{") {
      depth++;
      i++;
    } else if (s[i] === "}" && s[i + 1] === "}") {
      depth--;
      i++;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/** Split on `|` outside links and nested templates. */
export function splitParams(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === "{{" || two === "[[") {
      depth++;
      i++;
    } else if (two === "}}" || two === "]]") {
      depth--;
      i++;
    } else if (s[i] === "|" && depth === 0) {
      out.push(s.slice(from, i));
      from = i + 1;
    }
  }
  out.push(s.slice(from));
  return out;
}

export interface Template {
  name: string;
  /** Named parameters, trimmed. Positional ones are "1", "2", … */
  params: Record<string, string>;
  /** Offset in the text it was found in. */
  at: number;
}

/** Every template whose name matches, in page order, nested ones included. */
export function templates(s: string, name: RegExp): Template[] {
  const out: Template[] = [];
  for (let i = s.indexOf("{{"); i !== -1; i = s.indexOf("{{", i + 2)) {
    const end = closeBraces(s, i);
    if (end === -1) continue;
    const [head, ...rest] = splitParams(s.slice(i + 2, end - 2));
    if (!name.test(head.trim())) continue;
    const params: Record<string, string> = {};
    let n = 0;
    for (const p of rest) {
      const m = /^\s*([\w/ -]+?)\s*=([\s\S]*)$/.exec(p);
      if (m) params[m[1]] = m[2].trim();
      else params[String(++n)] = p.trim();
    }
    out.push({ name: head.trim(), params, at: i });
  }
  return out;
}

/** What a reader would see: links to their labels, a few templates to their text, no markup. */
export function plain(s: string): string {
  let t = clean(s);
  for (let guard = 0; guard < 20 && t.includes("{{"); guard++) {
    // Innermost templates first.
    const next = t.replace(/\{\{([^{}]*)\}\}/g, (_, body: string) => {
      const [head, ...args] = splitParams(body);
      const name = head.trim().toLowerCase();
      if (name === "nbsp" || name === "spaces") return " ";
      if (name === "start date") {
        const [y, m, d] = args.map((a) => a.trim());
        return `${y}-${m?.padStart(2, "0")}-${d?.padStart(2, "0")}`;
      }
      if (/^(small|nowrap|dow tooltip|abbr|tooltip|nobold|dts)$/.test(name)) return (args[0] ?? "").trim();
      if (name === "color") return (args[1] ?? "").trim();
      return "";
    });
    if (next === t) break;
    t = next;
  }
  return t
    .replace(/\[\[(?:[^[\]|]*\|)?([^[\]|]*)\]\]/g, "$1")
    .replace(/\[https?:\/\/\S+\s+([^\]]*)\]/g, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/'{2,}/g, "")
    .replace(/&nbsp;|\u00a0/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export interface Section {
  /** MediaWiki's own section number (&section=N): headings counted from 1 in page order. */
  index: number;
  level: number;
  heading: string;
  /** From this heading to the next one of the same or a higher level: subsections included. */
  body: string;
}

/** The page's sections. Comments go first, as MediaWiki ignores headings inside them. */
export function sections(wikitext: string): Section[] {
  const t = wikitext.replace(/<!--[\s\S]*?-->/g, "");
  const heads = [...t.matchAll(/^(={2,6})\s*(.+?)\s*\1[ \t]*$/gm)];
  return heads.map((h, i) => {
    const level = h[1].length;
    const end = heads.slice(i + 1).find((x) => x[1].length <= level)?.index ?? t.length;
    return { index: i + 1, level, heading: plain(h[2]), body: t.slice(h.index + h[0].length, end) };
  });
}

/**
 * The cells of every row of the wikitext tables in `s`, tables inside tables included. Handles
 * both ways a row is written (a cell a line, or `||` between cells) and drops cell attributes.
 */
export function tableRows(s: string): string[][] {
  const rows: string[][] = [];
  let row: string[] | null = null;
  const flush = () => {
    if (row?.length) rows.push(row);
    row = null;
  };
  for (const raw of clean(s).split("\n")) {
    const line = raw.trim();
    if (/^(\{\||\|\}|\|\+|\{\{)/.test(line)) {
      flush();
    } else if (/^\|-/.test(line)) {
      flush();
      row = [];
    } else if (/^[|!]/.test(line)) {
      row ??= [];
      const sep = line[0] === "!" ? /!!|\|\|/ : /\|\|/;
      for (const cell of line.slice(1).split(sep)) {
        row.push(cell.replace(/^[^[\]{}|]*=[^[\]{}|]*\|(?!\|)/, "").trim());
      }
    }
  }
  flush();
  return rows;
}
