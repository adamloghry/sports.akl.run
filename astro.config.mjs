import { readFileSync } from "node:fs";
import { defineConfig } from "astro/config";

// site.json is the one place the site's name and domain live (see README).
const site = JSON.parse(readFileSync(new URL("./site.json", import.meta.url), "utf8"));

// inlineStylesheets: "never" and assetsInlineLimit: 0 because the CSP in public/_headers
// (style-src 'self', script-src 'self', no 'unsafe-inline') would silently block an inlined
// <style> or <script>; Astro must always emit external files. checks.csp-output enforces it.
// No sitemap integration while the site is unlisted; see "Going public" in the README.
export default defineConfig({
  site: `https://${site.domain}`,
  trailingSlash: "ignore",
  build: { inlineStylesheets: "never", format: "directory" },
  vite: { build: { assetsInlineLimit: 0, target: "es2020" } },
});
