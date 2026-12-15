import { useEffect, useState } from "react";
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

type Saved = {
  alliances?: Alliance[];
  owners?: Record<string, string>;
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

export function usePlan() {
  const [alliances, setAlliances] = useState<Alliance[]>(starter);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [brush, setBrush] = useState<string | null>("al1");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE);
      if (raw) {
        const parsed = JSON.parse(raw) as Saved;
        if (Array.isArray(parsed.alliances) && parsed.alliances.length) {
          const next = parsed.alliances
            .filter((a) => a && typeof a.id === "string")
            .slice(0, MAX_ALLIANCES)
            .map((a, i) => ({
              id: a.id,
              tag: cleanTag(typeof a.tag === "string" ? a.tag : `A${i + 1}`) || `A${i + 1}`,
              color: Number.isInteger(a.color) ? a.color : i,
            }));
          if (next.length) {
            const colored = distinctColors(next);
            setAlliances(colored);
            const ids = new Set(next.map((a) => a.id));
            const owned: Record<string, string> = {};
            for (const [key, id] of Object.entries(parsed.owners ?? {})) {
              if (ids.has(id) && OUTPOSTS.some((o) => o.id === key)) owned[key] = id;
            }
            setOwners(owned);
            setBrush(colored[0].id);
            const max = next.reduce((n, a) => {
              const m = /^al(\d+)$/.exec(a.id);
              return m ? Math.max(n, Number(m[1])) : n;
            }, 3);
            seq = max;
          }
        }
      }
    } catch {
      /* ignore broken local storage */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STORAGE, JSON.stringify({ alliances, owners }));
  }, [alliances, owners, ready]);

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

  return {
    alliances,
    owners,
    brush,
    setBrush,
    setTag,
    cycleColor,
    addAlliance,
    removeAlliance,
    assign,
    clear,
    heldBy,
    ready,
  };
}

export function findOutpost(id: string | null): Outpost | null {
  if (!id) return null;
  return OUTPOSTS.find((o) => o.id === id) ?? null;
}
