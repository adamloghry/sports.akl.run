import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".json": "application/json",
};

/** Parse public/_headers into [{ pattern, re, headers: [name, value][] }], in file order. */
export function parseHeaders(file = path.join(ROOT, "public/_headers")) {
  const rules = [];
  let cur = null;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    if (/^\S/.test(line)) {
      const pattern = line.trim();
      const re = new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
      cur = { pattern, re, headers: [] };
      rules.push(cur);
      continue;
    }
    const i = line.indexOf(":");
    if (cur && i > 0) cur.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
  }
  return rules;
}

export async function serve(dir, port) {
  const root = path.resolve(dir);
  const rules = parseHeaders();
  const server = http.createServer(async (req, res) => {
    const send = (code, body, type) => {
      // Like Workers static assets: every rule whose pattern matches the request path applies.
      const reqPath = new URL(req.url, "http://x").pathname;
      for (const r of rules) if (r.re.test(reqPath)) for (const [k, v] of r.headers) res.setHeader(k, v);
      res.statusCode = code;
      if (type) res.setHeader("Content-Type", type);
      res.end(body);
    };
    try {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p.endsWith("/")) p += "index.html";
      let file = path.join(root, p);
      if (file !== root && !file.startsWith(root + path.sep)) return send(404, "not found", "text/plain");
      if ((await stat(file).catch(() => null))?.isDirectory()) file = path.join(file, "index.html");
      const body = await readFile(file);
      send(200, body, MIME[path.extname(file)] ?? "application/octet-stream");
    } catch {
      // Like the Worker (not_found_handling "404-page"): a miss gets dist/404.html with status 404.
      const page = await readFile(path.join(root, "404.html")).catch(() => null);
      if (page) send(404, page, MIME[".html"]);
      else send(404, "not found", "text/plain");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    port: server.address().port,
    close: () =>
      new Promise((r) => {
        server.closeAllConnections?.();
        server.close(() => r());
      }),
  };
}
