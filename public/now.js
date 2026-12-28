// What depends on the visitor's clock: how old the numbers are, and which games are today.
//
// The page already gives every day, time and update in full, in Seattle's time. This only adds to
// them. It runs right after the top of the page is parsed, so nothing is seen to change. A clock
// knows when a game was due to start. It cannot know that one began late or has ended, so once the
// start has passed this only says that the score is still to come.
(() => {
  const now = Date.now();
  const updated = document.getElementById("updated");
  const read = Date.parse(updated?.dateTime ?? "");
  // A clock behind the last update is wrong, so nothing here can be trusted: leave the page as built.
  if (!updated || !(now >= read - 60_000)) return;

  const zone = "America/Los_Angeles";
  const part = (ms, options) => new Intl.DateTimeFormat("en-US", { timeZone: zone, ...options }).format(ms);
  /** The calendar day in Seattle, as YYYY-MM-DD. */
  const dayOf = (ms) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(ms);
  const today = dayOf(now);
  const apart = (day) => Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);

  const minutes = Math.max(0, Math.floor((now - read) / 60_000));
  const hours = Math.floor(minutes / 60);
  const some = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  const age =
    minutes < 2
      ? "just now"
      : minutes < 60
        ? some(minutes, "minute")
        : hours < 48
          ? some(hours, "hour")
          : some(Math.floor(hours / 24), "day");
  updated.textContent = `${age}, ${updated.textContent}`;

  /** Today, Tonight (from 5 PM) or Tomorrow. Any other day keeps its date. */
  const word = (el) => {
    const away = apart(el.dataset.day);
    if (away === 1) return "Tomorrow";
    if (away !== 0) return "";
    const start = Date.parse(el.dataset.start ?? "");
    return Number(part(start || 0, { hour: "numeric", hourCycle: "h23" })) >= 17 && start
      ? "Tonight"
      : "Today";
  };
  const due = (el) => now >= Date.parse(el.dataset.start ?? "");

  // Next up: today's games stand out, and a game leaves the list when its day is over.
  const list = [...document.querySelectorAll(".soon li")];
  const shown = list.filter((li) => !li.hidden).length;
  const left = list.filter((li) => !li.dataset.day || apart(li.dataset.day) >= 0);
  for (const li of list) li.hidden = !left.slice(0, shown).includes(li);
  for (const li of left) {
    if (!li.dataset.day) continue;
    const said = word(li);
    if (said) li.querySelector("time").textContent = said;
    if (apart(li.dataset.day) === 0) li.classList.add("today");
    if (due(li))
      li.append(
        Object.assign(document.createElement("b"), { className: "due", textContent: "Score to come" }),
      );
  }

  // The same in each team's part, once those are parsed.
  document.addEventListener("DOMContentLoaded", () => {
    for (const p of document.querySelectorAll(".next[data-day]")) {
      if (apart(p.dataset.day) < 0 || due(p)) p.querySelector("b").textContent = "Score to come:";
      const said = word(p);
      if (said) p.querySelector("time").textContent = said;
      if (apart(p.dataset.day) === 0) p.classList.add("today");
    }
  });
})();
