// Picks one fun fact for each team, afresh on every page load, and another when asked.
//
// Every fact is in the page already, stacked in one place, with only the first one visible. This
// runs in the head, before anything is drawn, and names another one to show. So nothing moves or
// flashes, and nothing changes unless the reader presses the button. Without it, the first fact
// shows and there is no button.
(() => {
  const sets = document.currentScript?.dataset.facts;
  if (!sets) return;
  try {
    const picks = new Map(
      sets.split(" ").map((set) => {
        const [id, count] = set.split(":");
        return [id, { count: Number(count), at: Math.floor(Math.random() * Number(count)) }];
      }),
    );
    const sheet = new CSSStyleSheet();
    const show = () =>
      sheet.replaceSync(
        [...picks]
          .map(
            ([id, { at }]) =>
              `#${id}-facts > * { visibility: hidden } #${id}-facts > :nth-child(${at + 1}) { visibility: visible }`,
          )
          .concat(".another { display: inline-block }")
          .join("\n"),
      );
    show();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

    // The next one in the list, so that every fact comes round before any comes twice.
    document.addEventListener("click", (event) => {
      const id = event.target.closest?.(".another")?.dataset.part;
      const pick = picks.get(id);
      if (!pick) return;
      pick.at = (pick.at + 1) % pick.count;
      show();
      const fact = document.getElementById(`${id}-facts`).children[pick.at];
      document.getElementById("told").textContent = fact.firstElementChild.textContent;
    });
  } catch {
    // An older browser: the first fact stays.
  }
})();
