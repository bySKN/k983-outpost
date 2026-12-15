import { OUTPOSTS } from "@/lib/outposts";

const REPO = "bySKN/k983-outpost";
const FILE = "public/plan.json";
const TOKEN_KEY = "ks-github-token";
const MAX_ALLIANCES = 16;

export type CloudAlliance = {
  id: string;
  tag: string;
  color: number;
};

export type PlanFile = {
  updatedAt: string;
  alliances: CloudAlliance[];
  owners: Record<string, string>;
};

export function tokenStored() {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function rememberToken(value: string) {
  const token = value.trim();
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function parsePlan(raw: unknown): PlanFile | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as { alliances?: CloudAlliance[]; owners?: Record<string, string>; updatedAt?: string };
  if (!Array.isArray(data.alliances)) return null;
  const alliances = data.alliances
    .filter((a) => a && typeof a.id === "string")
    .slice(0, MAX_ALLIANCES)
    .map((a, i) => ({
      id: a.id,
      tag: typeof a.tag === "string" ? a.tag : `A${i + 1}`,
      color: Number.isInteger(a.color) ? a.color : i,
    }));
  const ids = new Set(alliances.map((a) => a.id));
  const owners: Record<string, string> = {};
  for (const [key, id] of Object.entries(data.owners ?? {})) {
    if (ids.has(id) && OUTPOSTS.some((o) => o.id === key)) owners[key] = id;
  }
  return {
    updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "",
    alliances,
    owners,
  };
}

export async function fetchRemotePlan(): Promise<PlanFile | null> {
  const response = await fetch(
    `https://raw.githubusercontent.com/${REPO}/main/${FILE}?t=${Date.now()}`,
  );
  if (response.status === 404) return null;
  if (!response.ok) return null;
  return parsePlan(await response.json());
}

export function newerPlan(local: PlanFile | null, remote: PlanFile | null): PlanFile | null {
  const localScore = local ? Object.keys(local.owners).length : -1;
  const remoteScore = remote ? Object.keys(remote.owners).length : -1;
  if (remoteScore < 0) return local;
  if (localScore < 0) return remote;
  if (remoteScore === 0 && localScore > 0) return local;
  if (localScore === 0 && remoteScore > 0) return remote;
  return (remote?.updatedAt ?? "") >= (local?.updatedAt ?? "") ? remote : local;
}

export async function saveRemotePlan(plan: PlanFile, token: string) {
  const auth = token.trim();
  if (!auth) throw new Error("Add a GitHub token first.");
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${auth}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const current = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE}?ref=main`, { headers });
  let sha: string | undefined;
  if (current.ok) {
    const body = (await current.json()) as { sha?: string };
    sha = body.sha;
  } else if (current.status !== 404) {
    throw new Error("GitHub could not read the saved plan.");
  }
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(plan, null, 2))));
  const saved = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE}`, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: "Save outpost plan",
      content,
      branch: "main",
      ...(sha ? { sha } : {}),
    }),
  });
  if (!saved.ok) {
    const detail = (await saved.json().catch(() => null)) as { message?: string } | null;
    throw new Error(detail?.message || "GitHub rejected the save.");
  }
}
