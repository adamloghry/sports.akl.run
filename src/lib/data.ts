// The saved numbers, checked at build time: a missing or half-written file stops the build,
// so the last good deploy stays up.
import loreJson from "../../data/lore.json";
import sonicsJson from "../../data/sonics.json";
import statusJson from "../../data/status.json";
import { FEEDS } from "./teams.ts";
import type { Status, TeamData } from "./types.ts";

const files = import.meta.glob<{ default: TeamData }>("../../data/teams/*.json", { eager: true });
const byId = new Map(Object.values(files).map((f) => [f.default.id, f.default]));

export const status = statusJson as Status;
export const sonics = sonicsJson;
export const lore = loreJson;

export function team(id: string): TeamData {
  const data = byId.get(id);
  if (!data?.standing?.record || !data.recent?.length || !data.sources?.length)
    throw new Error(`data/teams/${id}.json is missing or incomplete`);
  return data;
}

for (const f of FEEDS) team(f.id);
