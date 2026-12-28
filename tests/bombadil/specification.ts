// Property-based browser checks of the built site (run after `npm run build`).
// Bombadil clicks around from the home page; these must hold on every page it reaches.
// Add site-specific properties beside the generic ones (ebfg.akl.run checks its score cells, for one).
import { always } from "@antithesishq/bombadil";
import {
  actions,
  extract,
  getFingerprint,
  registerCustomAction,
  weighted,
  type ActionTemplate,
  type Fingerprint,
} from "@antithesishq/bombadil/browser";
import { defaultActions } from "@antithesishq/bombadil/browser/defaults";

export {
  noConsoleErrors,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults";

const page = extract(({ document, window }) => {
  const root = document.documentElement;
  const robots = document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "";
  const external = [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].filter(
    (a) => a.host && a.host !== window.location.host,
  );
  return {
    // A data download is a link too; page checks apply to HTML pages only.
    html: document.contentType === "text/html",
    width: window.innerWidth,
    scrollWidth: root.scrollWidth,
    host: window.location.host,
    robots,
    h1s: document.querySelectorAll("main h1").length,
    externalInsecure: external.filter((a) => a.protocol !== "https:").length,
    externalNoRel: external.filter((a) => !/noopener/.test(a.rel)).length,
    title: document.title,
    slips: (/\b(undefined|NaN)\b|\[object Object\]/.exec(document.body?.innerText ?? "") ?? [""])[0],
    unlabeledCharts: [...document.querySelectorAll("main svg")].filter(
      (s) =>
        !s.parentElement?.closest("svg") &&
        s.getAttribute("aria-hidden") !== "true" && // An emblem, not a chart.
        !(s.getAttribute("role") === "img" && s.getAttribute("aria-label")),
    ).length,
    // getAttribute, not .hash: an <a> inside an SVG chart has no .hash.
    deadAnchors: [...document.querySelectorAll('a[href^="#"]')]
      .map((a) => a.getAttribute("href") ?? "")
      .filter((h) => h.length > 1 && !document.getElementById(decodeURIComponent(h.slice(1)))).length,
    svgNaN: [...document.querySelectorAll("svg [d], svg [cx], svg [x], svg [y]")].filter((e) =>
      ["d", "cx", "cy", "x", "y"].some((k) => /NaN|Infinity/.test(e.getAttribute(k) ?? "")),
    ).length,
  };
});

/** Nothing on any page scrolls sideways (tables scroll inside their frame). */
export const noHorizontalOverflow = always(() => page.current.scrollWidth <= page.current.width + 1);

/** A page of this site, served locally (not an external page or the JSON download). */
const local = () => page.current.html && /^127\.0\.0\.1/.test(page.current.host);

/** Every page on this host says the same thing to crawlers (all noindex, or none). */
let firstRobots: string | null = null;
export const robotsConsistent = always(() => {
  if (!local()) return true;
  firstRobots ??= page.current.robots;
  return page.current.robots === firstRobots;
});

/** Every page has exactly one main heading. */
export const oneHeading = always(() => !local() || page.current.h1s === 1);

/** No chart was drawn from a missing number. */
export const chartsHaveNoNaN = always(() => page.current.svgNaN === 0);

/** Links off the site are https and open without a window.opener. */
export const externalLinksAreSafe = always(
  () => page.current.externalInsecure === 0 && page.current.externalNoRel === 0,
);

/** No page shows a JavaScript slip as text. */
export const noSlipText = always(() => !local() || page.current.slips === "");

/** Every chart says what it shows to a screen reader. */
export const chartsAreLabeled = always(() => !local() || page.current.unlabeledCharts === 0);

/** In-page links (the skip link, section links) land on something. */
export const anchorsResolve = always(() => !local() || page.current.deadAnchors === 0);

/** Clicking around the site never reaches the not-found page: no link is broken. */
export const neverNotFound = always(() => !local() || !/^Not found/.test(page.current.title));

const viewportChanges = actions(() => [
  { SetViewport: { width: 360, height: 740 } },
  { SetViewport: { width: 800, height: 900 } },
  { SetViewport: { width: 1440, height: 900 } },
]);

/** The front page always shows nine parts of one size, whatever the window. */
const parts = extract(({ document, window }) => {
  if (window.location.pathname !== "/" || document.contentType !== "text/html") return null;
  return [...document.querySelectorAll(".part")].map((p) => {
    const r = p.getBoundingClientRect();
    return {
      width: r.width,
      height: r.height,
      // Text that runs out of its part would be cut off by the part's edge.
      cut: [...p.querySelectorAll("h2, .record, .final, td, th")].filter((e) => {
        const t = e.getBoundingClientRect();
        return t.left < r.left - 1 || t.right > r.right + 1;
      }).length,
    };
  });
});
export const nineEqualParts = always(() => {
  const all = parts.current;
  if (!all) return true;
  const same = (k: "width" | "height") =>
    Math.max(...all.map((p) => p[k])) - Math.min(...all.map((p) => p[k])) <= 2;
  return all.length === 9 && same("width") && same("height");
});
/** What the visitor's clock adds: five games at most, none whose day has passed, one age for the numbers. */
const top = extract(({ document, window }) => {
  if (window.location.pathname !== "/" || document.readyState !== "complete") return null;
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(Date.now());
  const games = [...document.querySelectorAll<HTMLElement>(".soon li")].filter((li) => !li.hidden);
  return {
    games: games.length,
    past: games.filter((li) => li.dataset.day && li.dataset.day < day).length,
    updated: document.getElementById("updated")?.getAttribute("datetime") ?? "",
    latest: document.querySelectorAll(".latest li").length,
  };
});
export const topIsCurrent = always(() => {
  const t = top.current;
  return (
    !t || (t.games <= 5 && t.past === 0 && t.latest === 5 && /^\d{4}-\d\d-\d\dT[\d:]+Z$/.test(t.updated))
  );
});
/** On a phone the bar with every team is on the screen. On anything wider it is not drawn. */
const jump = extract(({ document, window }) => {
  const bar = document.querySelector(".jump");
  if (!bar || document.readyState !== "complete") return null;
  const r = bar.getBoundingClientRect();
  return {
    phone: window.innerWidth < 720,
    drawn: r.height > 0,
    links: bar.querySelectorAll("a").length,
    inView: r.top < window.innerHeight && r.bottom > 0,
    atEnd: window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 200,
  };
});
export const everyTeamInReach = always(() => {
  const j = jump.current;
  if (!j) return true;
  return j.phone ? j.drawn && j.links === 10 && (j.inView || j.atEnd) : !j.drawn;
});
/** Every part shows one fun fact, never none or two, and script or no script the page stays put. */
const shownFacts = extract(({ document, window }) =>
  window.location.pathname !== "/" ||
  document.contentType !== "text/html" ||
  document.readyState !== "complete"
    ? null
    : [...document.querySelectorAll(".facts")].map(
        (f) => [...f.children].filter((c) => window.getComputedStyle(c).visibility === "visible").length,
      ),
);
export const oneFactEach = always(() => {
  const all = shownFacts.current;
  return !all || (all.length === 9 && all.every((n) => n === 1));
});
export const nothingCutOff = always(() => (parts.current ?? []).every((p) => p.cut === 0));

// Coverage: random clicks alone miss most pages of a big site in a minute. This generator
// remembers every page the run has shown and, while the current page links to one it has not,
// clicks that link (scrolling it into view first). On a page with no new links, it opens a page
// it has seen a link to but not visited.
// tests/bombadil/coverage.mjs reads the trace afterwards and fails the run if any page of dist/
// was never reached.
const visited = new Set<string>();
const seen = new Set<string>();

const links = extract(({ document, window }) => {
  if (!document.body || document.contentType !== "text/html") return null;
  const out: { path: string; fingerprint: Fingerprint; point: { x: number; y: number } | null }[] = [];
  for (const a of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    if (a.host !== window.location.host || a.target === "_blank") continue;
    if (!a.pathname.endsWith("/")) continue;
    const style = window.getComputedStyle(a);
    if (style.display === "none" || style.visibility === "hidden") continue;
    const r = a.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const inView = x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight;
    out.push({ path: a.pathname, fingerprint: getFingerprint(a), point: inView ? { x, y } : null });
  }
  return { here: window.location.pathname, links: out };
});

/** Scroll the first link to `path` into the middle of the viewport, so a later step can click it. */
const reveal = registerCustomAction("revealLink", async (document, _window, path: string) => {
  const a = [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].find((x) => x.pathname === path);
  a?.scrollIntoView({ block: "center" });
});

/** Open a page of this site that some page linked to. */
const open = registerCustomAction("openPage", async (_document, window, path: string) => {
  window.location.assign(path);
});

const towardUnvisited = actions((): ActionTemplate[] => {
  const cur = links.current;
  if (!cur) return [];
  visited.add(cur.here);
  for (const l of cur.links) seen.add(l.path);
  const fresh = cur.links.filter((l) => !visited.has(l.path));
  const clickable = fresh.filter((l) => l.point);
  if (clickable.length)
    return clickable.map((l) => ({ Click: { fingerprint: l.fingerprint, point: l.point! } }));
  if (fresh.length) return [reveal(fresh[0].path)];
  const left = [...seen].find((p) => !visited.has(p));
  return left ? [open(left)] : [];
});

/** Mostly Bombadil's own clicks, scrolls and navigation; a steady pull toward pages not yet seen. */
export const exploration = weighted([
  [10, defaultActions],
  [3, viewportChanges],
  [12, towardUnvisited],
]);
