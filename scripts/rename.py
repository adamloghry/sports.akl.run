#!/usr/bin/env python3
"""Point a copy of the starter at a new site, or check that its names agree.

    nix run .#rename -- <name> <domain> "<Title>"     # e.g. notes notes.akl.run "Notes"
    python3 scripts/rename.py --check

<name> is the Worker and package name (lowercase letters, digits, hyphens; Cloudflare's rule
for Worker names). <domain> is the production host with no scheme. Writes site.json,
wrangler.jsonc ("name"), package.json and package-lock.json ("name"). Everything else reads
site.json. --check fails if those files disagree. Standard library only.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path.cwd()
NAME = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
DOMAIN = re.compile(
    r"^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$"
)
WRANGLER_NAME = re.compile(r'^(\s*"name":\s*)"[^"]*"', re.M)


def read_json(p):
    return json.loads((ROOT / p).read_text(encoding="utf-8"))


def write_json(p, data):
    (ROOT / p).write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


def wrangler_name():
    m = WRANGLER_NAME.search((ROOT / "wrangler.jsonc").read_text(encoding="utf-8"))
    return m and m.group(0).split('"')[-2]


def check():
    site = read_json("site.json")
    errors = []
    for key in ("name", "domain", "title", "description", "listed", "deployed"):
        if key not in site:
            errors.append(f"site.json: no {key!r}")
    if not NAME.match(site.get("name", "")):
        errors.append(
            f"site.json: name {site.get('name')!r} is not a valid Worker name"
        )
    if not DOMAIN.match(site.get("domain", "")):
        errors.append(
            f"site.json: domain {site.get('domain')!r} is not a host name (no scheme, no path)"
        )
    for label, got in (
        ("wrangler.jsonc", wrangler_name()),
        ("package.json", read_json("package.json").get("name")),
        ("package-lock.json", read_json("package-lock.json").get("name")),
        (
            "package-lock.json packages['']",
            read_json("package-lock.json")["packages"][""].get("name"),
        ),
    ):
        if got != site.get("name"):
            errors.append(f"{label}: name {got!r}, site.json says {site.get('name')!r}")
    for e in errors:
        print(f"rename --check: {e}", file=sys.stderr)
    if not errors:
        print(f"names agree: {site['name']} at {site['domain']}")
    return not errors


def rename(name, domain, title):
    if not NAME.match(name):
        sys.exit(
            f"name {name!r}: use lowercase letters, digits and hyphens, 63 at most"
        )
    if not DOMAIN.match(domain):
        sys.exit(
            f"domain {domain!r}: give a host name such as notes.akl.run (no https://, no path)"
        )
    site = read_json("site.json")
    site.update(name=name, domain=domain, title=title)
    if site.get("description", "").startswith("A new site, started from"):
        site["description"] = f"{title}."
    write_json("site.json", site)

    w = ROOT / "wrangler.jsonc"
    text, n = WRANGLER_NAME.subn(
        lambda m: f'{m.group(1)}"{name}"', w.read_text(encoding="utf-8"), count=1
    )
    if n != 1:
        sys.exit('wrangler.jsonc: no top-level "name" to rewrite')
    w.write_text(text, encoding="utf-8")

    pkg = read_json("package.json")
    pkg["name"] = name
    write_json("package.json", pkg)
    lock = read_json("package-lock.json")
    lock["name"] = name
    lock["packages"][""]["name"] = name
    write_json("package-lock.json", lock)
    print(f"renamed to {name} at {domain} ({title!r})")


def main(argv):
    if argv == ["--check"]:
        sys.exit(0 if check() else 1)
    if len(argv) != 3:
        sys.exit(__doc__.strip().splitlines()[2].strip())
    rename(*argv)
    sys.exit(0 if check() else 1)


if __name__ == "__main__":
    main(sys.argv[1:])
