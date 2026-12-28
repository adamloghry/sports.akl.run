# sports.akl.run

One page with the current record, recent form, next game and standings of Seattle's major teams, each in a look of its
own: Seahawks, Storm, Kraken, Mariners, UW Huskies, Sounders, Torrent and Reign, plus a place kept for the SuperSonics.

It is a static [Astro](https://astro.build) site with no JavaScript in the browser. GitHub Actions reads the scores,
commits them to `trunk`, and Cloudflare deploys the commit. Think of it as a scoreboard with a paper trail: every number
on the page is in a file in `data/`, and every file names the exact page revision it was read from.

This is an unofficial fan page. It is not affiliated with any team, league or the University of Washington.

## How the numbers get here

```
Wikipedia ──▶ scripts/update.ts ──▶ data/*.json ──▶ astro build ──▶ dist/ ──▶ Cloudflare
              (GitHub Actions)      (in git)
```

1. `.github/workflows/refresh.yml` runs `node scripts/update.ts`.
2. For each team, the script asks Wikipedia's API for the season page and its standings table. The readers are in
   `src/lib/wiki/`: one for each way the pages write a game log, one for all standings tables.
3. It works out the record, place, streak, last ten games and next game, and writes `data/teams/<id>.json`.
4. The job runs the unit tests, builds the site and checks it. Then it commits.

**Why Wikipedia:** it covers all ten feeds through one open API, and its licence lets a public site reuse the text. The
leagues' and broadcasters' own feeds are either undocumented or have terms that bar automated copying. The cost is lag:
volunteers usually add a final within hours, not minutes.

**When a read fails:** the team keeps its last good numbers, and its part of the page says when they are from. The script
also refuses numbers that do not hold up: a team missing from its own table, a season that got shorter, or a team name
that does not look like one. `data/status.json` records each feed's last good read.

### When it runs

Seattle time, set with the `timezone` key of the schedule:

| When | Why |
| --- | --- |
| Every day, 5:17 AM | Everything. Always commits, so the time on the page is true. |
| Sundays, 2:17 PM and 6:17 PM, September to February | Seahawks day games |
| Wed, Sat, Sun, Mon and Thu, 10:17 PM | Sounders and Seahawks nights |

The two extra kinds commit only when a team's page has changed. To refresh by hand: **Actions** > **Refresh scores** > **Run
workflow**.

GitHub turns off schedules in a public repository after 60 days with no activity. The daily commit prevents that.

## Work on it with jj

`trunk` is the main branch. The repository is used with [Jujutsu](https://jj-vcs.github.io/jj/) on top of git.

```sh
jj git clone --colocate https://github.com/adamloghry/sports.akl.run
cd sports.akl.run
jj config set --repo 'revset-aliases."trunk()"' 'trunk@origin'

jj new trunk                       # start a change
jj describe -m "kraken: deeper water"
jj git fetch                       # the refresh job commits to trunk every day
jj rebase -d trunk@origin
jj bookmark move trunk --to @      # when the checks pass
jj git push --bookmark trunk
```

The refresh job only ever touches `data/`, so a rebase conflicts only if you also changed `data/`. If it does, take
trunk's version.

Then, inside the dev shell (`direnv allow`, or `nix develop --impure`):

| Command | What it does |
| --- | --- |
| `dev` | Astro dev server |
| `check-site` | Build, then check links, headings and text slips |
| `test-browser` | Build, then run Bombadil (Linux only) |
| `nix flake check --impure` | Everything CI runs |
| `node scripts/update.ts` | Refresh `data/` from the live pages |
| `node scripts/update.ts --fixtures` | Rebuild `data/` from the saved pages in `tests/fixtures/`, with no network |

Without Nix: `npm ci && npm run dev`, with the Node version in `.node-version`.

## Change something

- **Add, drop or move a team:** `src/lib/teams.ts`. `FEEDS` says where each number is read, `PARTS` is the page's order.
- **Change a team's look:** `src/styles/parts/<id>.css` holds its colours, type and layout. Its emblem is in
  `src/components/Emblem.astro`, its chart in `src/components/Chart.astro`.
- **Update the SuperSonics:** `data/sonics.json` is kept by hand. The refresh never touches it. Each line names its source.
- **A new season:** nothing to do. The script tries next season's page first and moves over once it has a finished game.

Emblems are original drawings of sport gear and Northwest motifs. Do not add team logos, wordmarks or mascots: they are
trademarks.

## What is checked

`nix flake check --impure`, on every push:

| Check | What it proves |
| --- | --- |
| `build`, `astro-check` | The site builds from the lock files, and its types hold |
| `unit` | The readers, against saved Wikipedia pages: odd rows, late scores, a blanked page, vandalism, no network |
| `contrast` | Every text colour on every background it sits on meets WCAG 2.2 AA (4.5:1) |
| `site-links` | Links, one `h1` a page, titles, no "undefined" or "NaN" |
| `bombadil` | A browser clicking at random at three window sizes: nine equal parts, nothing cut off, no sideways scroll, no errors, no dead link, every page reached |
| `csp-output` | No inline script or style, which the site's security policy would block |
| `noindex` | The search engine signals agree with `listed` in `site.json` |
| `names`, `treefmt` | The site's name agrees everywhere; formatting |

## Set up Cloudflare (once)

1. In **Workers & Pages**, create an application by importing this repository.
   - **Project name:** `sports-akl-run`, exactly as in `wrangler.jsonc`.
   - **Git branch:** `trunk`.
   - **Build command:** `npm run build`. **Deploy command:** `npx wrangler deploy`.
2. On the Worker, **Settings** > **Domains & Routes** > **Add** > **Custom Domain**: `sports.akl.run`.
3. When the domain serves the site, set `"deployed": true` in `site.json` and push. The **Deploy check** workflow then
   compares the live site with each commit.

In GitHub: `trunk` must be the default branch, because schedules run only from it. The refresh job needs to push to
`trunk`, so a ruleset that requires pull requests must let GitHub Actions bypass it.

## Let search engines in

The site starts unlisted. To list it: set `"listed": true` in `site.json`, replace `public/robots.txt`, and delete the
`X-Robots-Tag` line from `public/_headers`. `checks.noindex` fails until all three agree.

## Licences

The numbers in `data/` and the excerpts in `tests/fixtures/` come from Wikipedia, by its contributors, under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and are shared here under the same licence. The fonts in
`public/assets/fonts/` are under the SIL Open Font License; each has its licence beside it. The `/credits/` page lists
every source.
