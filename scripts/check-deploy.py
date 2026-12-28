#!/usr/bin/env python3
"""Check the deployed site: headers, robots and the 404 page.

    python3 scripts/check-deploy.py                          # https://<site.json domain>, once
    python3 scripts/check-deploy.py --base http://127.0.0.1:8000
    python3 scripts/check-deploy.py --expect result --timeout 1200

Fetches /, /credits/ and a path that does not exist, and checks:
  - / and /credits/ answer 200 with every header of the `/*` block in public/_headers, value for
    value, and, while site.json says "listed": false, X-Robots-Tag and a robots meta tag that say
    noindex;
  - a stylesheet under /_astro/ named by / carries the `/_astro/*` Cache-Control;
  - the missing path answers 404 with the site's 404 page (title "Not found"). Headers on the 404
    are reported but do not fail the check: the docs do not say whether _headers applies to it.

--expect DIR waits for a deploy: it polls until every page in DIR (the build of the commit
being deployed, e.g. `nix build` -> result) is served byte for byte, then runs the checks. Workers
Builds deploys trunk outside GitHub, so the workflow cannot wait on it any other way.
Standard library only.
"""

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

# Further tries at the checks, --interval apart, while a deploy is still spreading.
SETTLE = 6

ROOT = Path(__file__).resolve().parents[1]
SITE = json.loads((ROOT / "site.json").read_text(encoding="utf-8"))
UA = f"{SITE['name']}-deploy-check/1 (+https://{SITE['domain']})"


def parse_headers(path):
    """{pattern: [(name, value)]} from a Cloudflare _headers file."""
    rules, cur = {}, None
    for line in Path(path).read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if not line[0].isspace():
            cur = rules.setdefault(line.strip(), [])
        elif cur is not None and ":" in line:
            k, v = line.split(":", 1)
            cur.append((k.strip(), v.strip()))
    return rules


def get(url):
    """(status, headers, body) for a GET; HTTP errors are answers, not exceptions."""
    req = urllib.request.Request(
        url, headers={"User-Agent": UA, "Cache-Control": "no-cache"}
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.headers, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def norm(v):
    return re.sub(r"\s+", " ", (v or "").strip())


def site_pages(dist):
    """URL paths of every page in a build: dist/a/b/index.html -> /a/b/."""
    out = []
    for f in sorted(Path(dist).rglob("index.html")):
        rel = f.parent.relative_to(dist).as_posix()
        out.append("/" if rel == "." else f"/{rel}/")
    return out


# Cloudflare can add its own scripts: email protection under /cdn-cgi/, and the
# Web Analytics beacon from static.cloudflareinsights.com.
CF_SCRIPT = re.compile(
    rb"<script[^>]*(?:/cdn-cgi/|cloudflareinsights\.com)[^>]*>\s*</script>\s*"
)


def same_page(body, local):
    return body == local or CF_SCRIPT.sub(b"", body) == CF_SCRIPT.sub(b"", local)


def why_differs(status, body, local):
    """One line saying how a served page differs from the build, for the log."""
    if status != 200:
        return f"HTTP {status}"
    body, local = CF_SCRIPT.sub(b"", body), CF_SCRIPT.sub(b"", local)
    i = next(
        (k for k, (a, b) in enumerate(zip(body, local)) if a != b),
        min(len(body), len(local)),
    )

    def ctx(b):
        return b[max(0, i - 40) : i + 80].decode("utf-8", "replace")

    return f"{len(body)} vs {len(local)} bytes, first difference at {i}: served {ctx(body)!r} / built {ctx(local)!r}"


def wait_for(base, dist, timeout, interval):
    """Poll until every page of `dist` is what `base` serves. False on timeout."""
    pages = site_pages(dist)
    deadline = time.monotonic() + timeout
    while True:
        stale = []
        first = None
        for p in pages:
            status, _, body = get(base + p)
            local = (Path(dist) / p.lstrip("/") / "index.html").read_bytes()
            if status != 200 or not same_page(body, local):
                stale.append(p)
                first = first or why_differs(status, body, local)
        if not stale:
            print(f"deployed: all {len(pages)} pages match {dist}")
            return True
        left = deadline - time.monotonic()
        print(
            f"waiting: {len(stale)} of {len(pages)} pages differ (e.g. {stale[0]}: {first}); {max(0, int(left))}s left"
        )
        if left <= 0:
            return False
        time.sleep(min(interval, max(1, left)))


def check(base, headers_file, dist=None):
    rules = parse_headers(headers_file)
    want = rules.get("/*", [])
    if not want:
        return [f"no /* block in {headers_file}"]
    errors, warnings = [], []

    def has_headers(path, h, into):
        for k, v in want:
            got = h.get(k)
            if got is None:
                into.append(f"{path}: missing {k}")
            elif norm(got) != norm(v):
                into.append(f"{path}: {k} is {got!r}, expected {v!r}")

    home = b""
    for path in ("/", "/credits/"):
        status, h, body = get(base + path)
        if status != 200:
            errors.append(f"{path}: status {status}, expected 200")
            continue
        has_headers(path, h, errors)
        if not SITE["listed"]:
            if "noindex" not in (h.get("X-Robots-Tag") or ""):
                errors.append(f"{path}: X-Robots-Tag does not say noindex")
            if not re.search(rb'<meta name="robots" content="noindex', body):
                errors.append(f"{path}: no noindex robots meta tag")
        if path == "/":
            home = body

    css = re.search(rb'(/_astro/[^"\'\s>]+\.css)', home)
    asset_rule = dict(rules.get("/_astro/*", [])).get("Cache-Control")
    if css and asset_rule:
        p = css.group(1).decode()
        status, h, _ = get(base + p)
        if status != 200:
            errors.append(f"{p}: status {status}, expected 200")
        elif norm(h.get("Cache-Control")) != norm(asset_rule):
            errors.append(
                f"{p}: Cache-Control is {h.get('Cache-Control')!r}, expected {asset_rule!r}"
            )
    elif asset_rule:
        errors.append("/: no /_astro/ stylesheet to check Cache-Control on")

    missing = f"/no-such-page-{uuid.uuid4().hex[:12]}/"
    status, h, body = get(base + missing)
    if status != 404:
        errors.append(f"{missing}: status {status}, expected 404")
    if not re.search(rb"<title>Not found", body):
        errors.append(f"{missing}: body is not the site's 404 page")
    elif (
        dist
        and (Path(dist) / "404.html").exists()
        and not same_page(body, (Path(dist) / "404.html").read_bytes())
    ):
        errors.append(f"{missing}: 404 page differs from {dist}/404.html")
    has_headers(missing, h, warnings)

    for w in warnings:
        print(f"warning: {w}")
    return errors


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--base", default=f"https://{SITE['domain']}")
    ap.add_argument("--headers", default=str(ROOT / "public" / "_headers"))
    ap.add_argument(
        "--expect", help="build directory whose pages must be live before checking"
    )
    ap.add_argument(
        "--timeout", type=int, default=900, help="seconds to wait with --expect"
    )
    ap.add_argument("--interval", type=int, default=30)
    a = ap.parse_args()
    base = a.base.rstrip("/")
    if a.expect and not wait_for(base, a.expect, a.timeout, a.interval):
        sys.exit(
            f"{base} does not serve {a.expect} after {a.timeout}s: the deploy did not land"
        )
    errors = check(base, a.headers, a.expect)
    # A new version reaches Cloudflare's servers one after another. For a minute or two after the
    # pages match, the next request can still meet the old one: a real fault outlasts that.
    for _ in range(SETTLE if a.expect else 0):
        if not errors:
            break
        print(f"not settled yet: {'; '.join(errors)}")
        time.sleep(a.interval)
        errors = check(base, a.headers, a.expect)
    for e in errors:
        print(f"error: {e}", file=sys.stderr)
    if errors:
        sys.exit(1)
    print(f"{base}: headers, robots and 404 page OK")


if __name__ == "__main__":
    main()
