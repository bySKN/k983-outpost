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

async function loadPlanFrom(url: string, headers?: Record<string, string>): Promise<PlanFile | null> {
  const response = await fetch(url, {
    cache: "no-store",
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { encoding?: string; content?: string };
  if (data?.encoding === "base64" && typeof data.content === "string") {
    const text = decodeURIComponent(escape(atob(data.content.replace(/\n/g, ""))));
    return parsePlan(JSON.parse(text));
  }
  return parsePlan(data);
}

function newerPlan(a: PlanFile, b: PlanFile) {
  return a.updatedAt >= b.updatedAt ? a : b;
}

export async function fetchRemotePlan(): Promise<PlanFile | null> {
  const stamp = Date.now();
  const base = import.meta.env.BASE_URL || "/";
  const token = tokenStored();
  const jobs = [
    loadPlanFrom(`${base}plan.json?t=${stamp}`),
    loadPlanFrom(`https://raw.githubusercontent.com/${REPO}/main/${FILE}?t=${stamp}`),
    loadPlanFrom(
      `https://api.github.com/repos/${REPO}/contents/${FILE}?ref=main&t=${stamp}`,
      token ? { Authorization: `Bearer ${token}` } : undefined,
    ),
  ];
  const results = await Promise.all(jobs.map((job) => job.catch(() => null)));
  const plans = results.filter((plan): plan is PlanFile => Boolean(plan?.updatedAt));
  if (!plans.length) throw new Error("Could not load the online plan.");
  return plans.reduce(newerPlan);
}

/** The saved online plan is the shared order. A phone must not keep an older local list. */
export function planToShow(local: PlanFile | null, remote: PlanFile | null): PlanFile | null {
  if (remote?.updatedAt) return remote;
  return local;
}

async function readMain(headers: Record<string, string>) {
  const response = await fetch(
    `https://api.github.com/repos/${REPO}/contents/${FILE}?ref=main&t=${Date.now()}`,
    { cache: "no-store", headers },
  );
  if (response.status === 404) return { missing: true as const, sha: undefined, updatedAt: "" };
  if (!response.ok) throw new Error("GitHub could not read the saved plan.");
  const body = (await response.json()) as { sha?: string; content?: string; encoding?: string };
  if (body.encoding !== "base64" || typeof body.content !== "string") {
    throw new Error("GitHub could not read the saved plan.");
  }
  const text = decodeURIComponent(escape(atob(body.content.replace(/\n/g, ""))));
  const existing = parsePlan(JSON.parse(text));
  return { missing: false as const, sha: body.sha, updatedAt: existing?.updatedAt ?? "" };
}

async function readExpected(headers: Record<string, string>, expected: string) {
  let current = await readMain(headers);
  for (let attempt = 0; attempt < 8 && !current.missing && current.updatedAt !== expected; attempt++) {
    await new Promise((resolve) => window.setTimeout(resolve, 400));
    current = await readMain(headers);
  }
  if (current.missing) {
    if (expected) throw new Error("The online plan changed. Reload the page before saving.");
    return current;
  }
  if (current.updatedAt !== expected) {
    throw new Error("The online plan changed. Reload the page before saving.");
  }
  return current;
}

export async function saveRemotePlan(plan: PlanFile, token: string, loadedAt: string) {
  const auth = token.trim();
  if (!auth) throw new Error("Add a GitHub token first.");
  const headers = {
    Authorization: `Bearer ${auth}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const current = await readExpected(headers, loadedAt);
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(plan, null, 2))));
  const saved = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE}`, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: "Save outpost plan",
      content,
      branch: "main",
      ...(current.sha ? { sha: current.sha } : {}),
    }),
  });
  if (!saved.ok) {
    const detail = (await saved.json().catch(() => null)) as { message?: string } | null;
    throw new Error(detail?.message || "GitHub rejected the save.");
  }
  const committed = (await saved.json()) as { commit?: { sha?: string } };
  const commit = committed.commit?.sha;
  if (!commit) throw new Error("GitHub did not confirm the save.");
  const check = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE}?ref=${commit}`, {
    cache: "no-store",
    headers,
  });
  if (!check.ok) throw new Error("GitHub accepted the save, but it could not be read back.");
  const stored = (await check.json()) as { content?: string; encoding?: string };
  if (stored.encoding !== "base64" || typeof stored.content !== "string") {
    throw new Error("GitHub accepted the save, but it could not be read back.");
  }
  const text = decodeURIComponent(escape(atob(stored.content.replace(/\n/g, ""))));
  const written = parsePlan(JSON.parse(text));
  const sameOwners = JSON.stringify(written?.owners ?? {}) === JSON.stringify(plan.owners);
  const sameAlliances =
    JSON.stringify(written?.alliances ?? []) === JSON.stringify(plan.alliances);
  if (!written || written.updatedAt !== plan.updatedAt || !sameOwners || !sameAlliances) {
    throw new Error("The save did not finish. The online plan does not match.");
  }
  return { updatedAt: written.updatedAt, outposts: Object.keys(written.owners).length };
}
