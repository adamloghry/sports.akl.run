// Picks one fun fact for each team, afresh on every page load. The whole of this site's script.
//
// Every fact is in the page already, stacked in one place, with only the first one visible. This
// runs in the head, before anything is drawn, and names another one to show. So nothing moves or
// flashes, and a screen reader never meets text that changes. Without it, the first fact shows.
(() => {
  const sets = document.currentScript?.dataset.facts;
  if (!sets) return;
  try {
    const rules = sets.split(" ").map((set) => {
      const [id, count] = set.split(":");
      const pick = Math.floor(Math.random() * Number(count)) + 1;
      return `#${id}-facts > * { visibility: hidden } #${id}-facts > :nth-child(${pick}) { visibility: visible }`;
    });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(rules.join("\n"));
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  } catch {
    // An older browser: the first fact stays.
  }
})();
