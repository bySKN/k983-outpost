import { useEffect, useRef, useState } from "react";
import { fetchRemotePlan, parsePlan, planToShow, type PlanFile } from "@/lib/cloud-plan";
import {
  ALLY_FILLS,
  MAX_PER_ALLIANCE,
  OUTPOSTS,
  TYPES,
  bonusOf,
  stackKey,
  type Outpost,
} from "@/lib/outposts";

const STORAGE = "ks-outpost-assign-v1";

export type Alliance = {
  id: string;
  tag: string;
  color: number;
};

let seq = 3;

function starter(): Alliance[] {
  return [
    { id: "al1", tag: "A1", color: 0 },
    { id: "al2", tag: "A2", color: 1 },
    { id: "al3", tag: "A3", color: 2 },
  ];
}

export const MAX_ALLIANCES = 16;

function distinctColors(list: Alliance[]): Alliance[] {
  const used = new Set<number>();
  return list.map((a) => {
    let color = ((a.color % ALLY_FILLS.length) + ALLY_FILLS.length) % ALLY_FILLS.length;
    if (used.has(color)) {
      const free = ALLY_FILLS.findIndex((_, i) => !used.has(i));
      if (free >= 0) color = free;
    }
    used.add(color);
    return { ...a, color };
  });
}

function nextColor(list: Alliance[]) {
  const used = new Set(list.map((a) => a.color));
  const free = ALLY_FILLS.findIndex((_, i) => !used.has(i));
  return free >= 0 ? free : list.length % ALLY_FILLS.length;
}

function cleanTag(value: string) {
  return value.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 16);
}

function readLocal(): PlanFile | null {
  try {
    const raw = localStorage.getItem(STORAGE);
    if (!raw) return null;
    return parsePlan(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function usePlan() {
  const [alliances, setAlliances] = useState<Alliance[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [brush, setBrush] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [updatedAt, setUpdatedAt] = useState("");
  const [loadedAt, setLoadedAt] = useState("");
  const [loadError, setLoadError] = useState("");
  const seen = useRef("");
  const synced = useRef("");
  const loadedAtRef = useRef("");
  const alliancesRef = useRef<Alliance[]>([]);
  const ownersRef = useRef<Record<string, string>>({});
  alliancesRef.current = alliances;
  ownersRef.current = owners;

  useEffect(() => {
    let cancel = false;
    (async () => {
      const local = readLocal();
      let remote: PlanFile | null = null;
      let failed = "";
      try {
        remote = await fetchRemotePlan();
      } catch {
        failed = "Could not load the online plan. It was not changed.";
      }
      const chosen = planToShow(local, remote) ?? {
        updatedAt: "",
        alliances: starter(),
        owners: {} as Record<string, string>,
      };
      const next = chosen.alliances.length
        ? chosen
        : { updatedAt: "", alliances: starter(), owners: {} as Record<string, string> };
      if (cancel) return;
      if (failed) setLoadError(failed);
      const colored = distinctColors(next.alliances);
      setAlliances(colored);
      setOwners(next.owners);
      setBrush(null);
      setUpdatedAt(next.updatedAt);
      setLoadedAt(remote?.updatedAt ?? "");
      loadedAtRef.current = remote?.updatedAt ?? "";
      const max = colored.reduce((n, a) => {
        const m = /^al(\d+)$/.exec(a.id);
        return m ? Math.max(n, Number(m[1])) : n;
      }, 3);
      seq = max;
      seen.current = JSON.stringify({ alliances: colored, owners: next.owners });
      synced.current = seen.current;
      localStorage.setItem(
        STORAGE,
        JSON.stringify({ alliances: colored, owners: next.owners, updatedAt: next.updatedAt }),
      );
      setReady(true);
    })();
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    let stop = false;
    async function pull(source: "all" | "raw") {
      if (document.visibilityState === "hidden") return;
      const localBody = JSON.stringify({ alliances: alliancesRef.current, owners: ownersRef.current });
      if (synced.current && localBody !== synced.current) return;
      try {
        const remote = await fetchRemotePlan(source);
        if (stop || !remote?.updatedAt || remote.updatedAt <= loadedAtRef.current) return;
        if (JSON.stringify({ alliances: alliancesRef.current, owners: ownersRef.current }) !== synced.current) return;
        const colored = distinctColors(remote.alliances);
        const body = JSON.stringify({ alliances: colored, owners: remote.owners });
        seen.current = body;
        synced.current = body;
        setAlliances(colored);
        setOwners(remote.owners);
        setUpdatedAt(remote.updatedAt);
        setLoadedAt(remote.updatedAt);
        loadedAtRef.current = remote.updatedAt;
        setLoadError("");
        localStorage.setItem(
          STORAGE,
          JSON.stringify({ alliances: colored, owners: remote.owners, updatedAt: remote.updatedAt }),
        );
      } catch {
        // Keep the plan on screen. The next look tries again.
      }
    }
    const timer = window.setInterval(() => void pull("raw"), 15000);
    const onLook = () => {
      if (document.visibilityState === "visible") void pull("all");
    };
    document.addEventListener("visibilitychange", onLook);
    window.addEventListener("focus", onLook);
    return () => {
      stop = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onLook);
      window.removeEventListener("focus", onLook);
    };
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const body = JSON.stringify({ alliances, owners });
    const first = seen.current === "";
    if (body === seen.current) return;
    seen.current = body;
    const stamp = first && updatedAt ? updatedAt : new Date().toISOString();
    if (stamp !== updatedAt) setUpdatedAt(stamp);
    localStorage.setItem(STORAGE, JSON.stringify({ alliances, owners, updatedAt: stamp }));
  }, [alliances, owners, ready, updatedAt]);

  function setTag(id: string, value: string) {
    setAlliances((prev) => prev.map((a) => (a.id === id ? { ...a, tag: cleanTag(value) } : a)));
  }

  function cycleColor(id: string) {
    setAlliances((prev) =>
      prev.map((a) => (a.id === id ? { ...a, color: (a.color + 1) % ALLY_FILLS.length } : a)),
    );
  }

  function addAlliance() {
    setAlliances((prev) => {
      if (prev.length >= MAX_ALLIANCES) return prev;
      seq += 1;
      const id = `al${seq}`;
      const next = [...prev, { id, tag: `A${prev.length + 1}`, color: nextColor(prev) }];
      setBrush(id);
      return next;
    });
  }

  function moveAlliance(id: string, dir: -1 | 1) {
    setAlliances((prev) => {
      const index = prev.findIndex((a) => a.id === id);
      const nextIndex = index + dir;
      if (index < 0 || nextIndex < 0 || nextIndex >= prev.length) return prev;
      const next = prev.slice();
      const [item] = next.splice(index, 1);
      next.splice(nextIndex, 0, item);
      return next;
    });
  }
  function removeAlliance(id: string) {
    setAlliances((prev) => prev.filter((a) => a.id !== id));
    setOwners((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) if (next[key] === id) delete next[key];
      return next;
    });
    setBrush((cur) => (cur === id ? null : cur));
  }

  function heldBy(allianceId: string, source: Record<string, string> = owners) {
    return OUTPOSTS.filter((o) => source[o.id] === allianceId);
  }

  function assign(id: string, allianceId: string): string | null {
    const outpost = OUTPOSTS.find((o) => o.id === id);
    const alliance = alliances.find((a) => a.id === allianceId);
    if (!outpost || !alliance) return "That alliance does not exist.";
    const held = heldBy(allianceId).filter((o) => o.id !== id);
    if (held.length >= MAX_PER_ALLIANCE) return "Max 12 outposts per alliance.";
    const twin = held.find((o) => stackKey(o) === stackKey(outpost));
    if (twin) {
      return `${TYPES[outpost.type].name} Lv. ${outpost.lv} is already on ${alliance.tag}. ${bonusOf(outpost)} does not stack.`;
    }
    setOwners((prev) => ({ ...prev, [id]: allianceId }));
    return null;
  }

  function clear(id: string) {
    setOwners((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function restore(id: string, allianceId: string | null) {
    setOwners((prev) => {
      if ((prev[id] ?? null) === allianceId) return prev;
      const next = { ...prev };
      if (allianceId) next[id] = allianceId;
      else delete next[id];
      return next;
    });
  }

  function snapshot(): PlanFile {
    const stamp = new Date().toISOString();
    setUpdatedAt(stamp);
    return { updatedAt: stamp, alliances: alliancesRef.current, owners: ownersRef.current };
  }

  function confirmSaved(stamp: string) {
    loadedAtRef.current = stamp;
    setLoadedAt(stamp);
  }

  function savedBase() {
    return loadedAtRef.current;
  }

  function replacePlan(next: PlanFile) {
    const colored = distinctColors(next.alliances.slice(0, MAX_ALLIANCES));
    setAlliances(colored);
    setOwners(next.owners);
    setBrush(null);
    const max = colored.reduce((n, a) => {
      const m = /^al(\d+)$/.exec(a.id);
      return m ? Math.max(n, Number(m[1])) : n;
    }, 3);
    seq = Math.max(seq, max);
    seen.current = "";
    setUpdatedAt(new Date().toISOString());
  }

  return {
    alliances,
    owners,
    brush,
    setBrush,
    setTag,
    cycleColor,
    addAlliance,
    removeAlliance,
    moveAlliance,
    assign,
    clear,
    restore,
    replacePlan,
    heldBy,
    ready,
    updatedAt,
    loadedAt,
    loadError,
    snapshot,
    confirmSaved,
    savedBase,
  };
}

export function findOutpost(id: string | null): Outpost | null {
  if (!id) return null;
  return OUTPOSTS.find((o) => o.id === id) ?? null;
}
