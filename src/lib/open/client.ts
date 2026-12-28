// Open season files on GitHub: one small CSV a league, no key. Read whole, once a run.
import { AGENT } from "../wiki/client.ts";

export interface OpenFile {
  text: string;
  /** When the publisher last rebuilt the file (ISO 8601, UTC). */
  modified: string;
}
export interface OpenClient {
  /** The file, or null when the publisher has none by that name (a season not started yet). */
  file(url: string): Promise<OpenFile | null>;
}

export class LiveOpen implements OpenClient {
  private readonly get: typeof fetch;
  private readonly wait: (ms: number) => Promise<void>;
  constructor(get: typeof fetch = fetch, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))) {
    this.get = get;
    this.wait = wait;
  }
  async file(url: string): Promise<OpenFile | null> {
    const host = new URL(url).pathname.split("/")[1];
    let problem = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await this.wait(attempt * 5000);
      try {
        const res = await this.get(url, {
          headers: { "User-Agent": AGENT },
          signal: AbortSignal.timeout(60_000),
        });
        if (res.status === 404) return null;
        if (res.ok) {
          const modified = new Date(res.headers.get("last-modified") ?? NaN);
          if (Number.isNaN(modified.getTime())) throw new Error(`${host} did not date its file`);
          return { text: await res.text(), modified: modified.toISOString().replace(/\.\d+Z$/, "Z") };
        }
        problem = `${host} answered ${res.status}`;
      } catch (e) {
        problem = `no answer from ${host} (${(e as Error).name})`;
      }
    }
    throw new Error(problem);
  }
}
