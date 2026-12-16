import { OUTPOSTS, TYPES, type OutpostType } from "@/lib/outposts";
import { parsePlan, type PlanFile } from "@/lib/cloud-plan";

const NAME_TO_TYPE = new Map<string, OutpostType>(
  Object.entries(TYPES).map(([type, info]) => [info.name, type as OutpostType]),
);

export function readImportedPlan(raw: unknown): PlanFile {
  if (!raw || typeof raw !== "object") throw new Error("That file is not a plan.");
  const data = raw as {
    alliances?: Array<{ id?: string; tag?: string; name?: string; color?: number }>;
    owners?: Record<string, string>;
    outposts?: Array<{ alliance?: string; name?: string; level?: number; x?: number; y?: number }>;
    updatedAt?: string;
  };
  if (Array.isArray(data.alliances) && data.alliances.some((a) => a && typeof a.id === "string")) {
    const parsed = parsePlan(data);
    if (!parsed?.alliances.length) throw new Error("No alliances in that file.");
    return parsed;
  }
  if (!Array.isArray(data.alliances) || !Array.isArray(data.outposts)) {
    throw new Error("That file is not an outpost export.");
  }
  const alliances = data.alliances.slice(0, 16).map((a, i) => ({
    id: `al${i + 1}`,
    tag: typeof a?.name === "string" && a.name.trim() ? a.name.trim().slice(0, 16) : `A${i + 1}`,
    color: Number.isInteger(a?.color) ? (a.color as number) : i,
  }));
  const idByName = new Map(alliances.map((a) => [a.tag, a.id]));
  const owners: Record<string, string> = {};
  let skipped = 0;
  for (const row of data.outposts) {
    const id = `${row.x}/${row.y}`;
    const post = OUTPOSTS.find((o) => o.id === id);
    const allianceId = typeof row.alliance === "string" ? idByName.get(row.alliance) : undefined;
    const type = typeof row.name === "string" ? NAME_TO_TYPE.get(row.name) : undefined;
    if (!post || !allianceId || type !== post.type || post.lv !== row.level) {
      skipped += 1;
      continue;
    }
    owners[id] = allianceId;
  }
  if (!alliances.length || !Object.keys(owners).length) throw new Error("Nothing to import.");
  if (skipped) throw new Error(`${skipped} rows did not match the map.`);
  return { updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "", alliances, owners };
}
