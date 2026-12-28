// The parts stand in order of their latest game, newest first. It is worked out at every build, so
// the page, its links and its reading order always agree.
import { sonics, team } from "./data.ts";
import { PARTS, type PartId } from "./teams.ts";

/** A team's feeds. The Huskies are three teams: the latest game of any of them counts. */
export const feedsOf = (id: PartId) =>
  id === "huskies" ? ["uw-football", "uw-women", "uw-men"] : id === "sonics" ? [] : [id];

/** Newest first. Two teams that last played on the same day keep the order of PARTS. */
export function byLastGame<T extends { id: string }>(parts: readonly T[], played: (p: T) => string): T[] {
  return [...parts].sort((a, b) => (played(a) > played(b) ? -1 : played(a) < played(b) ? 1 : 0));
}

export const lastPlayed = (id: PartId): string =>
  id === "sonics"
    ? sonics.lastGame.date
    : feedsOf(id)
        .map((f) => team(f).recent.at(-1)!.date)
        .sort()
        .at(-1)!;

export const ORDERED = byLastGame(PARTS, (p) => lastPlayed(p.id));
