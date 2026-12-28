# AGENTS.md

A static Astro site built and checked by a Nix flake, with scores refreshed by GitHub Actions and deployed by Cloudflare
Workers Builds from `trunk`. Read `README.md` first: it is the authority.

- `trunk` is the main branch. Never create or push `main`. Use `jj`, not `git`, for commits and bookmarks.
- The refresh job commits to `trunk` every day: `jj git fetch` and rebase before you push.
- `data/teams/*.json` and `data/status.json` are written by `scripts/update.ts`. Never edit them by hand.
  `data/sonics.json` is the opposite: only people edit it, and every line needs a source.
- `data/lore.json` is kept by hand too: one short fan tradition per team, each with a source. No lyrics, no likeness of a
  real person.
- Never show a made-up or remembered score. If a feed cannot be read, the last good numbers stay, with their date.
- Emblems are original. Never draw, trace or closely follow a team's logo, wordmark or mascot.
- The nine parts stay equal in size at every width. Bombadil checks it.
- Text colours are `#rrggbb` tokens on each part's class, so that `scripts/check-contrast.py` can read them. If a part's
  background gains a shade, add it to `SHADES` there.
- The order of the parts changes with every game. Check a new look beside every other part, not only today's neighbour.
- Win or loss must be clear without colour: by position, shape or a letter.
- No inline `<script>`, `<style>` or `style=`: the CSP in `public/_headers` blocks them silently. The page needs no
  JavaScript; keep it so.
- Every page has one `h1` and links `/credits/`. Every chart `<svg>` has `role="img"` and an `aria-label`; a decorative one
  has `aria-hidden="true"`.
- `site.json` holds the name and domain; change them only with `nix run .#rename`.
- Before pushing: `nix flake check --impure`.
- This repository is public. No account IDs, tokens or mail addresses in any file or commit message.
