# Saved pages and files

What the sources said on December 28, 2026, cut down to what the tests need, so they run with no network.

- `pages/*.wiki`: excerpts of the wikitext of twelve season pages: the headings, the last ten or so games, the next
  few, and one row of each odd shape (a bye, a postponed game, a neutral site, a shootout, overtime). References and
  goal scorers are mostly removed.
- `tables/*.html`: the standings, rebuilt with the same values, columns and markup shapes as the rendered pages, without
  their styling. The MLS and NWSL tables keep five rows of the full table, and the cells
  that say what each place leads to.
- `open/*.csv`: rows of the nflverse games file and the SportsDataverse NHL and PWHL files, with only the columns that the
  readers use.
- `wiki.ts`: hands them to the refresh as if they were the real sources. It holds each page's exact revision number.

`node scripts/update.ts --fixtures` writes `data/` from these files.

Text from Wikipedia, by its contributors, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The open files are by [nflverse](https://github.com/nflverse/nflverse-data) and
[SportsDataverse](https://github.com/sportsdataverse), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The revision numbers in `wiki.ts` lead to each page's history.
