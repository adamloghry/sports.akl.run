// What each part's chart draws and what it says under it. Colors and type are in src/styles/parts/.
export type ChartKind = "field" | "bolt" | "sounding" | "scorebook" | "wave" | "river" | "tiles" | "pennants";

export const LOOKS: Record<string, { kind: ChartKind; unit: string; key: string; bleed?: true }> = {
  seahawks: {
    kind: "field",
    bleed: true,
    unit: "points",
    key: "Up for wins, down for losses. Longer means a bigger margin. Above: the crowd shaking the ground in two playoff games.",
  },
  storm: {
    kind: "bolt",
    bleed: true,
    unit: "points",
    key: "Triangles are wins, circles are losses. Height is the margin.",
  },
  kraken: {
    kind: "sounding",
    bleed: true,
    unit: "goals",
    key: "Plush salmon, as thrown after a win, are wins. Pucks under water are losses. Distance is the margin.",
  },
  mariners: { kind: "scorebook", unit: "runs", key: "A filled base is a win. Seattle’s runs come first." },
  huskies: { kind: "pennants", unit: "points", key: "Pennants up are wins, down are losses." },
  sounders: { kind: "wave", unit: "goals", key: "Seattle’s goals rise, the other side’s drop." },
  torrent: {
    kind: "river",
    bleed: true,
    unit: "goals",
    key: "The higher the river, the bigger the win. Below the line is a loss. The otter is at the latest game.",
  },
  reign: {
    kind: "tiles",
    unit: "goals",
    key: "Top row wins, middle draws, bottom losses. Seattle’s goals first.",
  },
};
