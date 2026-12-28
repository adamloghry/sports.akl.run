# AGENTS.md

A static Astro site built and checked by a Nix flake, with scores refreshed by GitHub Actions and deployed by Cloudflare
Workers Builds from `trunk`. Read `README.md` first: it is the authority.

- `trunk` is the main branch. Never create or push `main`. Use `jj`, not `git`, for commits and bookmarks.
- The refresh job commits to `trunk` every day: `jj git fetch` and rebase before you push.
- `data/teams/*.json` and `data/status.json` are written by `scripts/update.ts`. Never edit them by hand.
  `data/sonics.json` is the opposite: only people edit it, and every line needs a source.
- `data/events.json` (news) and `data/facts.json` (fun facts) are kept by hand. Every line needs a source that you opened and
  read. No lyrics, no likeness of a real person, nothing about anyone's private life or health.
- An item in `data/events.json` needs the owner's yes. Never set `approved` yourself without it, and never put a draft in
  the file. `README.md` says how to preview drafts.
- Never say that a team is in or out of the playoffs, or how its season ended, from arithmetic or memory. `README.md` says
  which sources count. A clock cannot say that a game is over.
- `data/playoffs.json` is kept by hand: one rule for one season, with a source that you opened and read.
- Unit tests may not depend on today's numbers: the refresh job runs them before it commits.
- Never show a made-up or remembered score. If a feed cannot be read, the last good numbers stay, with their date.
- Emblems are original. Never draw, trace or closely follow a team's logo, wordmark or mascot.
- The nine parts stay equal in size at every width. Bombadil checks it.
- Text colours are `#rrggbb` tokens on each part's class, so that `scripts/check-contrast.py` can read them. If a part's
  background gains a shade, add it to `SHADES` there.
- The order of the parts changes with every game. Check a new look beside every other part, not only today's neighbour.
- Win or loss must be clear without colour: by position, shape or a letter.
- No inline `<script>`, `<style>` or `style=`: the CSP in `public/_headers` blocks them silently. The two
  scripts are `public/facts.js` and `public/now.js`. The page has to be complete without them.
- Every page has one `h1` and links `/credits/`. Every chart `<svg>` has `role="img"` and an `aria-label`; a decorative one
  has `aria-hidden="true"`.
- `site.json` holds the name and domain; change them only with `nix run .#rename`.
- Before pushing: `nix flake check --impure`.
- This repository is public. No account IDs, tokens or mail addresses in any file or commit message.
