# sports.akl.run

One page with the current record, recent form, next game and standings of Seattle's major teams, each in a look of its
own: Seahawks, Storm, Kraken, Mariners, UW Huskies, Sounders, Torrent and Reign, plus a place kept for the SuperSonics.
The team that played last comes first.

It is a static [Astro](https://astro.build) site with two small browser scripts, and it is complete without them. GitHub Actions reads the scores,
commits them to `trunk`, and Cloudflare deploys the commit. Think of it as a scoreboard with a paper trail: every number
on the page is in a file in `data/`, and every file names its source: a Wikipedia page's exact revision, or an open data
file and when it was last updated.

This is an unofficial fan page. It is not affiliated with any team, league or the University of Washington.

## How the numbers get here

```
nflverse, SportsDataverse ─┐
                           ├─▶ scripts/update.ts ──▶ data/*.json ──▶ astro build ──▶ dist/ ──▶ Cloudflare
Wikipedia ─────────────────┘   (GitHub Actions)      (in git)
```

1. `.github/workflows/refresh.yml` runs `node scripts/update.ts`.
2. For each team, the script reads every source it has. It keeps the one with the newest game, and the open file if both
   are level. If two sources disagree about the record, it says so in `data/status.json`.
3. It works out the record, place, streak, last ten games and next game, and writes `data/teams/<id>.json`.
4. The job runs the unit tests, builds the site and checks it. A second job, which runs nothing from this repository,
   commits the result.

| Feed | First source | Second source |
| --- | --- | --- |
| Seahawks | [nflverse](https://github.com/nflverse/nflverse-data) games file, updated during game days | Wikipedia |
| Kraken, Torrent | [SportsDataverse](https://github.com/sportsdataverse) schedule files, built overnight | Wikipedia |
| Storm, Mariners, Sounders, Reign, UW football and both UW basketball teams | Wikipedia | none |

The readers are in `src/lib/open/` and `src/lib/wiki/`. What they share, such as how a streak is counted, is in
`src/lib/season.ts`.

**Why these:** they need no key, cost nothing and have open licences. The leagues' and broadcasters' own feeds are either
undocumented or have terms that bar automated copying. The open licences cover the compilers' work; they cannot grant the
leagues' own rights. The cost is lag: usually hours, not minutes.

**When a read fails:** the team keeps its last good numbers, and its part of the page says when they are from. The script
also refuses numbers that do not hold up: results that do not add up to the record, a score no game could have, a team
missing from its own table, a season that got shorter, or a name that does not look like one. One broken team never holds
up the others. After three days without a good read the workflow fails, which makes GitHub send a mail.

**What it cannot catch:** a believable false edit on Wikipedia, for a team with one source, until someone reverts it.

### When it runs

Seattle time, set with the `timezone` key of the schedule:

| When | Why |
| --- | --- |
| Every day, 5:17 AM | Everything, after the overnight files are built |
| Sundays, 2:17 PM and 6:17 PM, September to February | Seahawks day games |
| Wed, Sat, Sun, Mon and Thu, 10:17 PM | Sounders and Seahawks nights |

A run commits when a number has changed, a feed has broken or recovered, or the last commit is 20 hours old. To refresh by hand: **Actions** > **Refresh scores** > **Run
workflow**.

GitHub turns off schedules in a public repository after 60 days with no activity. The daily commit prevents that.

## Three kinds of content

They are kept apart, so that one cannot break another.

| Kind | File | Who writes it | How long it lasts |
| --- | --- | --- | --- |
| Scores | `data/teams/*.json`, `data/status.json` | The refresh job | Until the next refresh |
| News | `data/events.json` | A person, after approval | To the item's `expires` day |
| Fun facts | `data/facts.json` | A person | For good, or to the fact's `recheck` day |

The rules for the last two are in `src/lib/news.ts`. The build stops when one is broken.

### Playoffs

Who is in, who is out and how a season ended is never worked out from the numbers. It is said only when one of these says it:

- **In and Out:** the marks in the standings on Wikipedia, or their "Qualification" column once every team has finished. The
  open files have no such marks, so those teams take Wikipedia's.
- **How a season ended:** the round named on the last playoff game, or an Out in the standings. For a league whose
  table does not say (baseball), `ending` in `data/playoffs.json`.
- **The playoff line:** each league's rule for one season, in `data/playoffs.json`, kept by hand with its source.

A season is over when its source lists no more games and the next one is a month or more away, the team is marked Out, or
three weeks have passed. The rules are in `src/lib/playoffs.ts`.

### News

At most three items for a team. Each one looks like this:

```json
{
  "id": "kraken-montour",
  "part": "kraken",
  "text": "Brandon Montour scored his 100th NHL goal in a 4–3 win over Dallas.",
  "date": "2026-12-03",
  "checked": "2026-12-28",
  "expires": "2027-01-10",
  "approved": "2026-12-29",
  "sources": [{ "publisher": "NHL.com", "title": "The page's title", "url": "https://..." }],
  "art": { "kind": "puck", "text": "100" }
}
```

- `text`: 130 characters at most.
- `date`: the day it happened or will happen.
- `expires`: the last day it shows, at most 90 days after `checked`. A distant event needs a new look at its sources by then.
- `approved`: without it the build stops, so a draft cannot be published by mistake.
- `art`, optional: a change to the team's emblem while the item lasts. `ART` in `src/lib/news.ts` lists the kinds. The page
  says under the item what the emblem shows because of it ("On the emblem: 100").
- `game`, optional: the team's next game, for when the score source does not list one yet. The score source wins.

To see drafts in place, keep the whole proposed list in a file outside the repository and run `DRAFTS=/path/to/drafts.json npm run build`.
That file
then stands in for `data/events.json`, and each item without `approved` is labeled **Draft** on the page.

An item whose `date` is in the last seven days, counted from the last refresh, gets a **New** mark. Nothing is stored in the
visitor's browser.

### Fun facts

10 to 20 for each team. All of them are in the page, stacked in one place, with one visible. `public/facts.js` picks which
one before anything is drawn, so nothing moves. **Another fact** moves to the next one and reads it aloud to a
screen reader. With scripts off, the first fact shows and there is no button. `/credits/` lists them all.

A fact with a `recheck` day is hidden from that day on. Read its source again, then move the day or remove the fact.

## What the visitor's clock adds

The page is built with full dates and Seattle times, so it reads right at any hour, in any time zone and with scripts off.
`public/now.js` adds how old the numbers are ("2 hours ago"), "Today", "Tonight" and "Tomorrow", by Seattle's calendar. When a
start time has passed, it says "Score to come": a clock cannot tell that a game began late or has ended. A game leaves "Next
up" when its day is over, or when a refresh brings its score. If the visitor's clock is behind the last update, the script
does nothing.

The exact time of the last update is always in the page: `<time id="updated" datetime="…">`, in UTC.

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
| `node scripts/update.ts` | Refresh `data/` from the live sources |
| `node scripts/update.ts --fixtures` | Rebuild `data/` from the saved pages and files in `tests/fixtures/`, with no network |

Without Nix: `npm ci && npm run dev`, with the Node version in `.node-version`.

## Change something

- **Add, drop or move a team:** `src/lib/teams.ts`. `FEEDS` says where each number is read, The page's order
  is worked out in `src/lib/order.ts` from each part's latest game: the Huskies go by the latest of their three teams, and
  a tie keeps the order of `PARTS`.
- **Change a team's look:** `src/styles/parts/<id>.css` holds its colours, type and layout. Its emblem is in
  `src/components/Emblem.astro`, its chart in `src/components/Chart.astro`, its wide drawing in `src/components/Scene.astro`. Any two parts can be
  neighbours, so each has a frame (`--edge`) that stands out from its own background.
- **Update the SuperSonics:** `data/sonics.json` is kept by hand. The refresh never touches it. Each line names its source.
- **A new season:** the numbers move over by themselves, once next season's page has a finished game. The playoff line does
  not: read the league's rule for the new season and add it to `data/playoffs.json`. Until then the table has no line.
- **Redraw the share picture and the bookmark icon** after an emblem, a team or the domain changes: `scripts/share-picture.mjs`
  says how. They show no scores and no news, so they do not go out of date.

Emblems are original drawings of sport gear and Northwest motifs. Do not add team logos, wordmarks or mascots: they are
trademarks.

## What is checked

`nix flake check --impure`, on every push:

| Check | What it proves |
| --- | --- |
| `build`, `astro-check` | The site builds from the lock files, and its types hold |
| `unit` | The readers, against saved pages and files: odd rows, late scores, a blanked page, vandalism, two sources that disagree, no network. The rules for news, facts and playoffs. Both browser scripts, on clocks before, during and after a game |
| `contrast` | Every text colour on every background it sits on meets WCAG 2.2 AA (4.5:1); frames 3:1 |
| `site-links` | Links, one `h1` a page, titles, no "undefined" or "NaN" |
| `bombadil` | A browser clicking at random at three window sizes: nine equal parts, one fun fact in each, no past game in "Next up", every team in reach on a phone, nothing cut off, no sideways scroll, no errors, no dead link, every page reached |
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
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and are shared here under the same licence; and from
nflverse and SportsDataverse, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), cut down and recalculated. The fonts in
`public/assets/fonts/` are under the SIL Open Font License; each has its licence beside it. The `/credits/` page lists
every source.
