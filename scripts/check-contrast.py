#!/usr/bin/env python3
"""Check every colour pair the page uses for text against WCAG 2.2 AA (4.5:1), and every part's
frame against the part inside it (3:1), so that any two parts can stand side by side.

    python3 scripts/check-contrast.py

Reads the tokens on each part's class in src/styles/parts/<id>.css and the frame's two palettes in
src/styles/main.css. A part whose background is more than one colour is checked on each of them:
add a new shade to SHADES when a part's background changes.
Standard library only.
"""

import re
import sys
from pathlib import Path

STYLES = Path(__file__).resolve().parents[1] / "src" / "styles"

# Every solid colour that text can sit on besides --bg: gradients at their ends, stripes, patterns.
SHADES = {
    "seahawks": ["#0d3a66"],
    "storm": ["#f7c900"],
    "kraken": ["#0a4a5a", "#00283b"],
    "mariners": ["#c9dedd"],
    "sounders": ["#26b545"],
    "reign": ["#1e1622"],
}
PARTS = [
    "seahawks",
    "storm",
    "kraken",
    "mariners",
    "huskies",
    "sounders",
    "torrent",
    "sonics",
    "reign",
]


def tokens(block):
    return dict(re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{6})\b", block))


def lum(hexc):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (int(hexc[i : i + 2], 16) for i in (1, 3, 5))
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


def ratio(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def main():
    bad, pairs = [], 0

    def need(where, fg, bg, least=4.5):
        nonlocal pairs
        pairs += 1
        if ratio(fg, bg) < least:
            bad.append(f"{where}: {fg} on {bg} is {ratio(fg, bg):.2f}:1, needs {least}")

    for part in PARTS:
        css = (STYLES / "parts" / f"{part}.css").read_text()
        block = re.search(rf"^\.{part} \{{(.*?)^\}}", css, re.S | re.M)
        t = tokens(block.group(1)) if block else {}
        missing = {"bg", "ink", "soft", "acc", "mine", "mine-ink", "edge"} - t.keys()
        if missing:
            bad.append(f"{part}: no {', '.join(sorted(missing))}")
            continue
        for shade in [t["bg"], *SHADES.get(part, [])]:
            for name in ("ink", "soft", "acc"):
                need(f"{part} --{name}", t[name], shade)
        for shade in [t["bg"], *SHADES.get(part, [])]:
            need(f"{part} frame", t["edge"], shade, 3)
        need(f"{part} own row", t["mine-ink"], t["mine"])

    css = (STYLES / "main.css").read_text()
    light, dark = re.search(
        r":root \{(.*?)\}.*?prefers-color-scheme: dark\) \{\s*:root \{(.*?)\}",
        css,
        re.S,
    ).groups()
    for mode, block in (("light", light), ("dark", dark)):
        t = tokens(block)
        for name in ("ink", "soft", "acc"):
            need(f"{mode} --{name}", t[name], t["bg"])

    for b in bad:
        print(b, file=sys.stderr)
    print(f"check-contrast: {pairs} pairs, {len(bad)} problems")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
