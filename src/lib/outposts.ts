export type OutpostType =
  | "build"
  | "gather"
  | "produce"
  | "research"
  | "attack"
  | "train"
  | "defense"
  | "march";

export type Outpost = {
  id: string;
  type: OutpostType;
  lv: 1 | 2 | 3 | 4;
  x: number;
  y: number;
};

type Bonus = Partial<Record<1 | 2 | 3 | 4, string>>;

export const TYPES: Record<
  OutpostType,
  { name: string; code: string; mark: string; bonus: Bonus }
> = {
  build: {
    name: "Builder's Guild",
    code: "BG",
    mark: "BLD",
    bonus: { 1: "+5% Construction Speed", 3: "+8% Construction Speed" },
  },
  gather: {
    name: "Forager Grove",
    code: "FG",
    mark: "GTH",
    bonus: { 1: "+5% Gathering Speed" },
  },
  produce: {
    name: "Harvest Altar",
    code: "HA",
    mark: "PRD",
    bonus: { 1: "+5% Resource Production" },
  },
  research: {
    name: "Scholar's Tower",
    code: "ST",
    mark: "RSH",
    bonus: { 1: "+5% Research Speed", 3: "+8% Research Speed" },
  },
  attack: {
    name: "Arsenal",
    code: "AR",
    mark: "ATK",
    bonus: { 2: "+5% Troop Attack", 4: "+8% Troop Attack" },
  },
  train: {
    name: "Drill Camp",
    code: "DC",
    mark: "TRN",
    bonus: { 2: "+5% Training Speed" },
  },
  defense: {
    name: "Armoury",
    code: "AM",
    mark: "DEF",
    bonus: { 2: "+5% Troop Defense", 4: "+8% Troop Defense" },
  },
  march: {
    name: "Frontier Lodge",
    code: "FL",
    mark: "MCH",
    bonus: { 3: "+15% March Speed" },
  },
};

export const TYPE_ORDER: OutpostType[] = [
  "attack",
  "defense",
  "build",
  "research",
  "train",
  "march",
  "produce",
  "gather",
];

function op(type: OutpostType, lv: Outpost["lv"], x: number, y: number): Outpost {
  return { id: `${x}/${y}`, type, lv, x, y };
}

export const OUTPOSTS: Outpost[] = [
  op("build", 1, 1068, 138),
  op("build", 1, 537, 138),
  op("build", 1, 138, 138),
  op("build", 1, 138, 666),
  op("build", 1, 138, 1038),
  op("build", 1, 666, 1068),
  op("build", 1, 1068, 567),
  op("build", 1, 1068, 1068),
  op("build", 3, 486, 327),
  op("build", 3, 768, 867),
  op("build", 3, 867, 567),
  op("build", 3, 327, 666),
  op("defense", 2, 666, 138),
  op("defense", 2, 438, 267),
  op("defense", 2, 138, 537),
  op("defense", 2, 237, 768),
  op("defense", 2, 537, 1038),
  op("defense", 2, 738, 957),
  op("defense", 2, 1068, 666),
  op("defense", 2, 957, 438),
  op("defense", 4, 816, 717),
  op("defense", 4, 387, 717),
  op("defense", 4, 588, 327),
  op("research", 1, 957, 237),
  op("research", 1, 666, 267),
  op("research", 1, 237, 237),
  op("research", 1, 267, 537),
  op("research", 1, 237, 957),
  op("research", 1, 537, 936),
  op("research", 1, 936, 537),
  op("research", 1, 957, 957),
  op("research", 3, 867, 327),
  op("research", 3, 327, 327),
  op("research", 3, 327, 867),
  op("research", 3, 867, 867),
  op("attack", 2, 867, 138),
  op("attack", 2, 366, 138),
  op("attack", 2, 138, 438),
  op("attack", 2, 138, 867),
  op("attack", 2, 438, 1068),
  op("attack", 2, 1068, 327),
  op("attack", 2, 1068, 867),
  op("attack", 2, 867, 1068),
  op("attack", 4, 816, 486),
  op("attack", 4, 387, 486),
  op("attack", 4, 588, 867),
  op("gather", 1, 957, 138),
  op("gather", 1, 537, 87),
  op("gather", 1, 138, 237),
  op("gather", 1, 87, 666),
  op("gather", 1, 267, 1068),
  op("gather", 1, 636, 1137),
  op("gather", 1, 1137, 567),
  op("gather", 1, 1068, 936),
  op("produce", 1, 1068, 237),
  op("produce", 1, 768, 138),
  op("produce", 1, 237, 138),
  op("produce", 1, 138, 327),
  op("produce", 1, 138, 957),
  op("produce", 1, 327, 1038),
  op("produce", 1, 1068, 747),
  op("produce", 1, 957, 1068),
  op("train", 2, 237, 486),
  op("train", 2, 138, 747),
  op("train", 2, 486, 957),
  op("train", 2, 768, 1038),
  op("train", 2, 957, 747),
  op("train", 2, 1068, 486),
  op("train", 2, 486, 138),
  op("train", 2, 768, 237),
  op("march", 3, 768, 327),
  op("march", 3, 327, 567),
  op("march", 3, 486, 867),
  op("march", 3, 867, 666),
];

export const MAX_PER_ALLIANCE = 12;

export const ALLY_FILLS = [
  "var(--color-a1)",
  "var(--color-a2)",
  "var(--color-a3)",
  "var(--color-a4)",
  "var(--color-a5)",
  "var(--color-a6)",
  "var(--color-a7)",
  "var(--color-a8)",
  "var(--color-a9)",
  "var(--color-a10)",
  "var(--color-a11)",
  "var(--color-a12)",
  "var(--color-a13)",
  "var(--color-a14)",
  "var(--color-a15)",
  "var(--color-a16)",
];

export function bonusOf(o: Outpost) {
  return TYPES[o.type].bonus[o.lv] ?? "";
}

export function shortBonus(o: Outpost) {
  return bonusOf(o)
    .replace("Construction Speed", "Build")
    .replace("Gathering Speed", "Gather")
    .replace("Resource Production", "Prod")
    .replace("Research Speed", "Research")
    .replace("Troop Attack", "ATK")
    .replace("Training Speed", "Train")
    .replace("Troop Defense", "DEF")
    .replace("March Speed", "March");
}

export function stackKey(o: Outpost) {
  return `${o.type}:${o.lv}`;
}
