// Draws public/share.png (link previews, 1200 by 630) and public/icon.png (a saved bookmark, 180 by
// 180) from the site's own emblems. No scores and no news on them, so they do not go out of date.
//
//   echo '{"items":[]}' > /tmp/no-news.json && DRAFTS=/tmp/no-news.json npm run build
//   CHROME=$(command -v chromium) node scripts/share-picture.mjs && npm run build
//
// Run it again after an emblem or a team changes. The first build has no news, so every emblem is
// in its everyday form.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import site from "../site.json" with { type: "json" };
import { serve } from "../tests/e2e/serve.mjs";

const server = await serve(fileURLToPath(new URL("../dist", import.meta.url)), 0);
const chrome = spawn(
  process.env.CHROME ?? "chromium",
  [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--remote-debugging-port=0",
    `--user-data-dir=${mkdtempSync(path.join(tmpdir(), "share-"))}`,
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
const socket = await new Promise((resolve, reject) => {
  let log = "";
  chrome.stderr.on("data", (d) => {
    log += d;
    const url = /ws:\/\/\S+/.exec(log)?.[0];
    if (url) resolve(url);
  });
  setTimeout(() => reject(new Error(`Chromium did not start: ${log}`)), 20_000);
});
const tabs = await (await fetch(`http://127.0.0.1:${new URL(socket).port}/json`)).json();
const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let last = 0;
const waiting = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) waiting.get(d.id)(d.result ?? d);
};
const send = (method, params = {}) =>
  new Promise((r) => {
    waiting.set(++last, r);
    ws.send(JSON.stringify({ id: last, method, params }));
  });
const run = async (expression) =>
  (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;

/** Keep the nine links of the title, and lay them out as a picture. */
const picture = async (file, width, height, css) => {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await send("Page.navigate", { url: `http://127.0.0.1:${server.port}/` });
  await new Promise((r) => setTimeout(r, 1200));
  await run(`(async () => {
    const list = document.querySelector(".mast ul"), title = document.querySelector(".mast h1");
    const page = document.createElement("div");
    page.className = "picture";
    page.append(title, Object.assign(document.createElement("p"), { textContent: "${site.domain}" }), list);
    document.body.replaceChildren(page);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(${JSON.stringify(css)});
    document.adoptedStyleSheets = [sheet];
    await document.fonts.ready;
  })()`);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(new URL(`../public/${file}`, import.meta.url), Buffer.from(data, "base64"));
};

const common = `
  html, body { overflow: hidden }
  .picture { background: #fff; color: #16191d; box-sizing: border-box }
  .picture ul { list-style: none; margin: 0; padding: 0; display: grid }
  .picture a { display: grid; place-items: center; height: 100%; background: var(--bg); overflow: hidden }
  .picture a > :not(svg) { display: none }
  .picture .emblem.emblem.emblem.emblem { display: block; position: static; z-index: 0; align-self: center; margin: 0; overflow: visible }
`;
await picture(
  "share.png",
  1200,
  630,
  `${common}
  .picture { height: 630px; display: grid; grid-template: 1fr auto / 1fr auto; align-items: end }
  .picture h1 { margin: 0; padding: 0 0 44px 40px; font: 800 236px/.86 "Saira Extra Condensed"; white-space: nowrap }
  .picture p { margin: 0 40px 0 0; font: 600 30px/1 "Instrument Sans"; writing-mode: vertical-rl; rotate: 180deg; align-self: center }
  .picture ul { grid-column: 1 / -1; grid-template-columns: repeat(9, 1fr); height: 300px }
  .picture .emblem.emblem.emblem.emblem { width: 108px; height: 108px }`,
);
await picture(
  "icon.png",
  180,
  180,
  `${common}
  .picture h1, .picture p { display: none }
  .picture ul { grid-template: repeat(3, 60px) / repeat(3, 60px) }
  .picture .emblem.emblem.emblem.emblem { width: 46px; height: 46px }`,
);
ws.close();
chrome.kill();
await server.close();
console.log("Wrote public/share.png and public/icon.png");
