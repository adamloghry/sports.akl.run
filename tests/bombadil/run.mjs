// Property-based browser check of the built site. Run after `npm run build`.
//   node tests/bombadil/run.mjs [site]   (default dist/; `nix flake check` passes the built package)
// BOMBADIL names the binary (default: the npm package's), CHROME the browser. After a clean run
// the trace must show every page of the site (tests/bombadil/coverage.mjs); BOMBADIL_COVERAGE=0
// skips that for a short local run.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "../e2e/serve.mjs";
import { checkCoverage } from "./coverage.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.resolve(process.argv[2] || path.join(ROOT, "dist"));
if (!existsSync(path.join(dist, "index.html")))
  throw new Error(`${dist}/index.html missing: run npm run build first`);
const bombadil = process.env.BOMBADIL || path.join(ROOT, "node_modules/.bin/bombadil");
mkdirSync(path.join(ROOT, "tmp"), { recursive: true });

// The devShell sets CHROME to the flake-pinned Chromium on Linux (see flake.nix), so the
// browser is the one flake.lock names. Bombadil runs on Linux only; outside the shell, set CHROME.
function chromiumPath() {
  const p = process.env.CHROME || process.env.CHROMIUM;
  if (!p || !existsSync(p))
    throw new Error("CHROME is not set to a Chromium binary: run inside `nix develop`, or set CHROME");
  return p;
}

const server = await serve(dist, 0);
try {
  const traceDir = await mkdtemp(path.join(ROOT, "tmp/bombadil-"));
  const args = [
    "browser",
    "test",
    "--headless",
    "--no-sandbox",
    "--exit-on-violation",
    "--time-limit",
    process.env.BOMBADIL_TIME_LIMIT || "90s",
    "--output-path",
    path.join(traceDir, "trace.bin"),
    `http://127.0.0.1:${server.port}/`,
    "tests/bombadil/specification.ts",
  ];
  console.log(`Bombadil trace: ${traceDir}/trace.bin`);
  const child = spawn(bombadil, args, {
    cwd: ROOT,
    env: { ...process.env, CHROME: chromiumPath() },
    stdio: "inherit",
  });
  const [code, signal] = await once(child, "exit");
  if (signal) throw new Error(`Bombadil stopped by ${signal}`);
  process.exitCode = code;
  if (code === 0 && process.env.BOMBADIL_COVERAGE !== "0") {
    const missing = checkCoverage(path.join(traceDir, "trace.bin"), dist, bombadil);
    if (missing.length) process.exitCode = 1;
  }
} finally {
  await server.close();
}
