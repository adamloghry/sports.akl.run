#!/usr/bin/env python3
"""Check a built site (dist/ or the Nix output) without a browser.

    python3 scripts/check-site.py dist

Fails when
  - a same-site link, image or stylesheet points at a file that is not in the build,
  - a link's #fragment names no id on the target page,
  - a page's visible text shows "undefined", "NaN", "Infinity", "null" or "[object Object]",
  - a word runs straight into a link with no space ("in the<a href=…>"),
  - a page has no <title> or not exactly one <h1>,
  - a chart <svg> has no role="img" and aria-label,
  - there is no credits/ page, or a page does not link it (the footer in Base.astro does).
Bombadil checks what it happens to reach in a browser; this checks every page, every build.
Add site-specific page rules to main() below the generic ones.
Standard library only.
"""

import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

SLIPS = re.compile(r"\b(undefined|NaN|Infinity|null)\b|\[object Object\]")
GLUED = re.compile(r"[A-Za-z]<a\s")


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids, self.refs, self.text = set(), [], []
        self.title = ""
        self.h1 = 0
        self.svgs_unlabeled = 0
        self._skip = 0
        self._in_title = False
        self._svg_depth = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "a" and a.get("name"):
            self.ids.add(a["name"])
        for k in ("href", "src"):
            if a.get(k) and tag in ("a", "link", "img", "script", "use", "source"):
                self.refs.append(a[k])
        if tag in ("script", "style"):
            self._skip += 1
        if tag == "title":
            self._in_title = True
        if tag == "h1":
            self.h1 += 1
        if tag == "svg":
            if self._svg_depth == 0 and not (
                a.get("role") == "img" and a.get("aria-label")
            ):
                if a.get("aria-hidden") != "true":
                    self.svgs_unlabeled += 1
            self._svg_depth += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self._skip -= 1
        if tag == "title":
            self._in_title = False
        if tag == "svg":
            self._svg_depth -= 1

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if not self._skip:
            self.text.append(data)


def target(site, page, ref):
    """The file a same-site reference resolves to, or None for an off-site one."""
    u = urlsplit(ref)
    if u.scheme or u.netloc:
        return None, None
    path = unquote(u.path)
    if not path:
        return page, u.fragment
    base = site if path.startswith("/") else page.parent
    p = (base / path.lstrip("/")).resolve()
    if p.is_dir() or path.endswith("/"):
        p = p / "index.html"
    return p, u.fragment


def main():
    site = Path(sys.argv[1] if len(sys.argv) > 1 else "dist").resolve()
    pages = {p.resolve(): Page() for p in site.rglob("*.html")}
    for p, parsed in pages.items():
        parsed.feed(p.read_text(encoding="utf-8"))
    errors = []
    for p, parsed in pages.items():
        rel = p.relative_to(site)
        for ref in parsed.refs:
            if ref.startswith(("mailto:", "tel:", "data:")):
                continue
            t, frag = target(site, p, ref)
            if t is None:
                continue
            if not t.exists():
                errors.append(f"{rel}: broken link {ref}")
            elif frag and t in pages and frag not in pages[t].ids:
                errors.append(f"{rel}: {ref} names no #{frag} on its page")
        html = p.read_text(encoding="utf-8")
        for m in GLUED.finditer(html):
            ctx = html[max(0, m.start() - 30) : m.end() + 20].replace("\n", " ")
            errors.append(f"{rel}: text runs into a link: …{ctx}…")
        text = " ".join(parsed.text)
        for m in SLIPS.finditer(text):
            ctx = text[max(0, m.start() - 40) : m.end() + 40].replace("\n", " ")
            errors.append(f"{rel}: shows {m.group(0)!r}: …{ctx}…")
        if not parsed.title.strip():
            errors.append(f"{rel}: no <title>")
        if parsed.h1 != 1:
            errors.append(f"{rel}: {parsed.h1} <h1> elements")
        if parsed.svgs_unlabeled:
            errors.append(
                f"{rel}: {parsed.svgs_unlabeled} <svg> without role=img and aria-label"
            )
    credits = site / "credits" / "index.html"
    if not credits.exists():
        errors.append(
            "no credits/ page: every site lists its sources and credits there"
        )
    for p, parsed in pages.items():
        if not any(
            r.split("#")[0].rstrip("/").endswith("/credits") for r in parsed.refs
        ):
            errors.append(f"{p.relative_to(site)}: does not link the credits page")
    for e in errors:
        print(e, file=sys.stderr)
    print(f"check-site: {len(pages)} pages, {len(errors)} problems")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
