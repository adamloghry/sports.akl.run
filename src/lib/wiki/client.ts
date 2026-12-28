// The two calls the refresh makes to Wikipedia's API, one at a time, as its etiquette asks:
// https://www.mediawiki.org/wiki/API:Etiquette

export interface PageRevision {
  title: string;
  revision: number;
  edited: string;
  content: string;
}

export interface Rendered {
  html: string;
  revision: number;
}

export interface WikiClient {
  /** false for saved excerpts, whose game logs are cut short. */
  readonly whole: boolean;
  /** The current wikitext of each page that exists. */
  pages(titles: string[]): Promise<Map<string, PageRevision>>;
  /** The HTML of one section of a page (0-based as MediaWiki counts), or of the whole page. */
  render(title: string, section?: number): Promise<Rendered>;
}

const API = "https://en.wikipedia.org/w/api.php";
export const AGENT = "sports.akl.run-refresh/1.0 (https://sports.akl.run/credits/)";

interface QueryPage {
  title: string;
  missing?: boolean;
  revisions?: { revid: number; timestamp: string; slots?: { main?: { content?: string } } }[];
}
interface QueryAnswer {
  continue?: Record<string, string>;
  query?: { pages: QueryPage[]; normalized?: { from: string; to: string }[] };
}
interface ParseAnswer {
  parse?: { revid: number; text: string };
}

export class LiveWiki implements WikiClient {
  readonly whole = true;
  private readonly get: typeof fetch;
  private readonly wait: (ms: number) => Promise<void>;
  constructor(get: typeof fetch = fetch, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))) {
    this.get = get;
    this.wait = wait;
  }

  private async call<T>(params: Record<string, string>): Promise<T> {
    const query = new URLSearchParams({ format: "json", formatversion: "2", maxlag: "5", ...params });
    let problem = "";
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt) await this.wait(attempt * 5000);
      let res: Response;
      try {
        res = await this.get(`${API}?${query}`, {
          headers: { "User-Agent": AGENT, "Accept-Encoding": "gzip" },
          signal: AbortSignal.timeout(30_000),
        });
      } catch (e) {
        problem = `no answer from Wikipedia (${(e as Error).name})`;
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        problem = `Wikipedia answered ${res.status}`;
        const after = Number(res.headers.get("retry-after"));
        if (after > 0) await this.wait(Math.min(after, 60) * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`);
      const body = (await res.json()) as T & { error?: { code: string; info: string } };
      // Replicas are behind: the API asks clients to come back later.
      if (body.error?.code === "maxlag") {
        problem = "Wikipedia is busy";
        continue;
      }
      if (body.error) throw new Error(`Wikipedia: ${body.error.code}`);
      return body;
    }
    throw new Error(problem);
  }

  async pages(titles: string[]): Promise<Map<string, PageRevision>> {
    const out = new Map<string, PageRevision>();
    // Season pages are large, so a few at a time; "continue" covers an answer cut short.
    for (let i = 0; i < titles.length; i += 5) {
      let more: Record<string, string> | undefined = {};
      while (more) {
        const answer: QueryAnswer = await this.call<QueryAnswer>({
          action: "query",
          titles: titles.slice(i, i + 5).join("|"),
          prop: "revisions",
          rvprop: "ids|timestamp|content",
          rvslots: "main",
          ...more,
        });
        for (const p of answer.query?.pages ?? []) {
          const r = p.revisions?.[0];
          const content = r?.slots?.main?.content;
          if (r && content)
            out.set(p.title, { title: p.title, revision: r.revid, edited: r.timestamp, content });
        }
        more = answer.continue;
      }
    }
    return out;
  }

  async render(title: string, section?: number): Promise<Rendered> {
    const { parse } = await this.call<ParseAnswer>({
      action: "parse",
      page: title,
      prop: "text|revid",
      disablelimitreport: "1",
      disableeditsection: "1",
      ...(section === undefined ? {} : { section: String(section) }),
    });
    if (!parse) throw new Error("Wikipedia sent no page");
    return { html: parse.text, revision: parse.revid };
  }
}
