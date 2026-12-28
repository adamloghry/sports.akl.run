// The files Cloudflare reads verbatim, and site.json, which everything else reads: keep their
// promises from changing silently.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHeaders } from "../e2e/serve.mjs";
import { SITE } from "../../src/lib/site";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("site.json", () => {
  it("names a valid Worker and a bare host", () => {
    expect(SITE.name).toMatch(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/);
    expect(SITE.domain).toMatch(/^([a-z0-9-]+\.)+[a-z]{2,}$/);
    expect(typeof SITE.listed).toBe("boolean");
    expect(typeof SITE.deployed).toBe("boolean");
  });
  it("agrees with wrangler.jsonc and package.json", () => {
    expect(read("wrangler.jsonc")).toMatch(new RegExp(`^\\s*"name": "${SITE.name}"`, "m"));
    expect(JSON.parse(read("package.json")).name).toBe(SITE.name);
  });
});

describe("_headers", () => {
  const h = read("public/_headers");
  const lines = h.split("\n");
  it("stays within Cloudflare's limits (100 rules, 2,000 characters a line)", () => {
    expect(lines.filter((l) => /^\S/.test(l)).length).toBeLessThanOrEqual(100);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(2000);
  });
  it("sends HSTS and a CSP with no inline scripts or styles", () => {
    expect(h).toMatch(/Strict-Transport-Security: max-age=\d{8,}/);
    const csp = h.match(/Content-Security-Policy: (.*)/)?.[1] ?? "";
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("style-src 'self';");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });
  it("parses the way the test server applies it", () => {
    const rules = parseHeaders();
    expect(rules[0].pattern).toBe("/*");
    expect(rules.find((r) => r.pattern === "/_astro/*")?.headers).toContainEqual([
      "Cache-Control",
      "public, max-age=31536000, immutable",
    ]);
  });
  it("says noindex exactly when the site is unlisted", () => {
    expect(/X-Robots-Tag: noindex/.test(h)).toBe(!SITE.listed);
  });
});

describe("robots.txt", () => {
  const r = read("public/robots.txt");
  it("disallows everything exactly when the site is unlisted", () => {
    expect(/^Disallow: \/$/m.test(r)).toBe(!SITE.listed);
  });
});
