import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Menu, Plus, X } from "lucide-react";
import { KingdomMap } from "@/components/kingdom-map";
import {
  ALLY_FILLS,
  MAX_PER_ALLIANCE,
  OUTPOSTS,
  TYPE_ORDER,
  TYPES,
  bonusOf,
  type Outpost,
  type OutpostType,
} from "@/lib/outposts";
import { usePlan, MAX_ALLIANCES } from "@/lib/plan-store";
import { rememberToken, saveRemotePlan, tokenStored } from "@/lib/cloud-plan";
import { readImportedPlan } from "@/lib/import-plan";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const plan = usePlan();
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<OutpostType | "all">("all");
  const [levelFilter, setLevelFilter] = useState<1 | 2 | 3 | 4 | "all">("all");
  const [allyFilter, setAllyFilter] = useState<string | "all">("all");
  const [focusToken, setFocusToken] = useState(0);
  const [notice, setNotice] = useState("");
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [stale, setStale] = useState(false);
  const buildId = String(import.meta.env.VITE_BUILD || "").slice(0, 7);

  useEffect(() => {
    if (!buildId) return;
    let stop = false;
    const check = () => {
      fetch(`${import.meta.env.BASE_URL}build.txt`, { cache: "no-store" })
        .then((res) => (res.ok ? res.text() : ""))
        .then((text) => {
          const live = text.trim().slice(0, 7);
          if (!stop && live && live !== buildId) setStale(true);
        })
        .catch(() => undefined);
    };
    check();
    const timer = window.setInterval(check, 60000);
    window.addEventListener("focus", check);
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [buildId]);

  useEffect(() => {
    setToken(tokenStored());
  }, []);

  useEffect(() => {
    if (!saving) return;
    const blockLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", blockLeave);
    return () => window.removeEventListener("beforeunload", blockLeave);
  }, [saving]);

  const visible = (o: Outpost) =>
    (typeFilter === "all" || o.type === typeFilter) &&
    (levelFilter === "all" || o.lv === levelFilter) &&
    (allyFilter === "all" || plan.owners[o.id] === allyFilter);

  const byAlliance = useMemo(
    () =>
      plan.alliances.map((a) => ({
        alliance: a,
        posts: OUTPOSTS.filter((o) => plan.owners[o.id] === a.id).sort(
          (p, q) => q.lv - p.lv || TYPE_ORDER.indexOf(p.type) - TYPE_ORDER.indexOf(q.type),
        ),
      })),
    [plan.alliances, plan.owners],
  );

  function focus(id: string) {
    setSelected(id);
    setFocusToken((n) => n + 1);
  }

  function searchCoords() {
    const nums = query.match(/-?\d+/g)?.map(Number) ?? [];
    if (nums.length < 2) {
      setNotice("Enter X and Y, for example 816 717.");
      return;
    }
    const [x, y] = nums;
    const exact = OUTPOSTS.find((o) => o.x === x && o.y === y);
    let hit = exact ?? null;
    if (!hit) {
      let best = Infinity;
      for (const o of OUTPOSTS) {
        const d = (o.x - x) ** 2 + (o.y - y) ** 2;
        if (d < best) {
          best = d;
          hit = o;
        }
      }
    }
    if (!hit) return;
    setTypeFilter("all");
    setLevelFilter("all");
    setAllyFilter("all");
    focus(hit.id);
    const where = `${TYPES[hit.type].name} Lv.${hit.lv} · ${hit.x}, ${hit.y}`;
    setNotice(exact ? where : `No exact match. Nearest is ${where}.`);
  }

  const canEdit = token.trim().length > 0;
  const lastAssign = useRef<{ id: string; prev: string | null; at: number } | null>(null);

  useEffect(() => {
    if (!canEdit) plan.setBrush(null);
  }, [canEdit, plan.ready]);

  function onPick(id: string) {
    setSelected(id);
    if (stale) {
      setNotice("Press F5 before editing. A new version is live.");
      return;
    }
    if (!canEdit || !plan.brush || plan.owners[id] === plan.brush) {
      if (canEdit) setNotice("");
      return;
    }
    lastAssign.current = { id, prev: plan.owners[id] ?? null, at: Date.now() };
    setNotice(plan.assign(id, plan.brush) ?? "");
  }

  function requireEdit() {
    if (stale) {
      setNotice("Press F5 before editing. A new version is live.");
      return false;
    }
    if (canEdit) return true;
    setNotice("Enter the GitHub token to edit.");
    return false;
  }

  function onInspect(id: string) {
    const recent = lastAssign.current;
    if (recent && Date.now() - recent.at < 400) {
      plan.restore(recent.id, recent.prev);
      lastAssign.current = null;
    }
    setSelected(id);
    setHover(id);
    setNotice("");
  }

  function exportPlan() {
    const rows = OUTPOSTS.flatMap((o) => {
      const alliance = plan.alliances.find((a) => a.id === plan.owners[o.id]);
      if (!alliance) return [];
      return [
        {
          alliance: alliance.tag,
          name: TYPES[o.type].name,
          level: o.lv,
          bonus: bonusOf(o),
          x: o.x,
          y: o.y,
        },
      ];
    });
    const payload = {
      alliances: plan.alliances.map((a) => ({ name: a.tag, color: a.color })),
      outposts: rows,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "outposts.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function saveOnline() {
    const auth = token.trim();
    rememberToken(auth);
    if (stale) {
      setNotice("Press F5 before editing. A new version is live.");
      return;
    }
    if (!auth) {
      setNotice("Paste a GitHub token with write access to k983-outpost.");
      return;
    }
    setSaving(true);
    try {
      const snap = plan.snapshot();
      const confirmed = await saveRemotePlan(snap, auth, plan.savedBase());
      plan.confirmSaved(confirmed.updatedAt);
      const when = new Date(confirmed.updatedAt).toLocaleTimeString();
      setNotice(`Saved online at ${when}. GitHub confirmed ${confirmed.outposts} outposts.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  function importPlan(file: File) {
    if (stale) {
      setNotice("Press F5 before editing. A new version is live.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const next = readImportedPlan(JSON.parse(String(reader.result)));
        plan.replacePlan(next);
        setNotice(`Imported ${Object.keys(next.owners).length} outposts. Press Save online to keep them.`);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Import failed.");
      }
    };
    reader.readAsText(file);
  }

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-paper">
      <header className="hidden shrink-0 items-center gap-2 border-b border-line px-3 py-2 md:flex">
        <h1 className="shrink-0 text-sm font-semibold tracking-normal text-ink">Outposts</h1>
        <input
          type="password"
          value={token}
          onChange={(e) => {
            setToken(e.target.value);
            rememberToken(e.target.value);
          }}
          placeholder="GitHub token"
          aria-label="GitHub token"
          autoComplete="off"
          className="h-7 w-28 shrink-0 rounded-md border border-line bg-transparent px-2 text-xs text-ink"
        />
        <form
          className="flex shrink-0"
          onSubmit={(e) => {
            e.preventDefault();
            searchCoords();
          }}
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="X Y"
            aria-label="Search coordinates"
            className="h-7 w-24 rounded-md border border-line bg-transparent px-2 text-xs text-ink tabular-nums"
          />
        </form>
        <div className="ml-auto flex items-center gap-2 overflow-x-auto">
          <div className="flex gap-1">
            <FilterChip active={typeFilter === "all"} onClick={() => setTypeFilter("all")}>
              All
            </FilterChip>
            {TYPE_ORDER.map((t) => (
              <FilterChip key={t} active={typeFilter === t} onClick={() => setTypeFilter(t)}>
                {TYPES[t].mark}
              </FilterChip>
            ))}
          </div>
          <span className="h-4 w-px shrink-0 bg-line" aria-hidden />
          <div className="flex gap-1">
            <span className="self-center pr-1 text-xs text-muted">Level</span>
            <FilterChip active={levelFilter === "all"} onClick={() => setLevelFilter("all")}>
              All
            </FilterChip>
            {([1, 2, 3, 4] as const).map((lv) => (
              <FilterChip key={lv} active={levelFilter === lv} onClick={() => setLevelFilter(lv)}>
                {String(lv)}
              </FilterChip>
            ))}
          </div>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <KingdomMap
          owners={plan.owners}
          alliances={plan.alliances}
          selected={selected}
          labelId={hover ?? selected}
          visible={visible}
          focusId={selected}
          focusToken={focusToken}
          onPick={onPick}
          onInspect={onInspect}
          onHover={setHover}
        />
        <ToolsMenu
          className="absolute top-2 right-12 z-30 hidden md:block"
          saving={saving}
          canSave={!stale && canEdit && plan.ready && !plan.loadError}
          token={token}
          onToken={(value) => {
            setToken(value);
            rememberToken(value);
          }}
          onExport={exportPlan}
          onImport={importPlan}
          onSave={saveOnline}
        />
        {stale && (
          <p className="absolute top-12 right-14 left-2 z-30 rounded-md border border-line bg-paper px-2 py-1 text-xs text-risk">
            A new version is live. Press F5 before you edit or save.
          </p>
        )}
        {plan.ready && plan.alliances.length > 0 && (
          <aside
            className="legend-scroll absolute top-2 left-2 z-10 flex max-w-[calc(100%-3.25rem)] flex-row flex-nowrap overflow-x-auto rounded-md border border-line bg-paper md:right-auto md:max-h-[75%] md:w-36 md:max-w-none md:flex-col md:overflow-x-hidden md:overflow-y-auto"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setAllyFilter("all")}
              className={`flex h-7 shrink-0 items-center gap-1.5 px-2 text-left text-xs md:w-full ${allyFilter === "all" ? "bg-accent text-accent-ink" : "text-muted"}`}
            >
              <span className="md:hidden">All</span>
              <span className="hidden min-w-0 flex-1 truncate md:block">All alliances</span>
              <span className="tabular-nums">{byAlliance.reduce((n, row) => n + row.posts.length, 0)}</span>
            </button>
            {byAlliance.map(({ alliance, posts }) => (
              <button
                key={alliance.id}
                type="button"
                onClick={() => setAllyFilter((cur) => (cur === alliance.id ? "all" : alliance.id))}
                className={`flex h-7 shrink-0 items-center gap-1.5 px-2 text-left text-xs md:w-full ${allyFilter === alliance.id ? "bg-panel text-ink" : "text-ink"}`}
              >
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: ALLY_FILLS[alliance.color] }} />
                <span className="max-w-16 truncate md:max-w-none md:min-w-0 md:flex-1">{alliance.tag}</span>
                <span className="tabular-nums text-muted">{posts.length}</span>
              </button>
            ))}
          </aside>
        )}
        {(notice || plan.loadError) && (
          <p className="pointer-events-none absolute bottom-2 left-3 right-16 text-sm text-risk" role="status">
            {notice || plan.loadError}
          </p>
        )}
        <p className="pointer-events-none absolute right-2 bottom-1 z-10 text-[10px] tabular-nums text-muted">
          {String(import.meta.env.VITE_BUILD || "dev").slice(0, 7)}
        </p>
      </div>

      <section className="hidden shrink-0 border-t border-line bg-panel md:block">
        <div className="ally-rail">
          <div className="ally-rail-inner">
          {!plan.ready && <p className="px-3 py-6 text-sm text-muted">Loading the saved plan…</p>}
          {plan.ready && byAlliance.map(({ alliance, posts }, index) => {
            const on = plan.brush === alliance.id;
            return (
              <article
                key={alliance.id}
                className={`flex w-60 shrink-0 flex-col border-r border-line ${on ? "bg-paper" : ""}`}
              >
                <header className="flex items-center gap-1 px-2 py-1.5">
                  <button
                    type="button"
                    aria-label={`Color ${alliance.tag}`}
                    disabled={!canEdit}
                    onClick={() => requireEdit() && plan.cycleColor(alliance.id)}
                    className="size-6 shrink-0 rounded-sm disabled:opacity-60"
                    style={{ background: ALLY_FILLS[alliance.color] }}
                  />
                  <input
                    aria-label={`Tag ${alliance.tag}`}
                    suppressHydrationWarning
                    value={alliance.tag}
                    maxLength={16}
                    readOnly={!canEdit}
                    onChange={(e) => requireEdit() && plan.setTag(alliance.id, e.target.value)}
                    className="h-7 min-w-0 flex-1 bg-transparent font-sans text-sm font-semibold text-ink read-only:cursor-default"
                  />
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={!canEdit}
                    onClick={() => requireEdit() && plan.setBrush(on ? null : alliance.id)}
                    className={`h-7 rounded-md px-1.5 text-xs tabular-nums disabled:opacity-60 ${on ? "bg-accent text-accent-ink" : "text-muted"}`}
                  >
                    {posts.length}/{MAX_PER_ALLIANCE}
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${alliance.tag} left`}
                    disabled={!canEdit || saving || index === 0}
                    onClick={() => requireEdit() && plan.moveAlliance(alliance.id, -1)}
                    className="grid size-7 place-items-center text-muted disabled:opacity-30"
                  >
                    <ChevronLeft className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${alliance.tag} right`}
                    disabled={!canEdit || saving || index === byAlliance.length - 1}
                    onClick={() => requireEdit() && plan.moveAlliance(alliance.id, 1)}
                    className="grid size-7 place-items-center text-muted disabled:opacity-30"
                  >
                    <ChevronRight className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${alliance.tag}`}
                    disabled={!canEdit}
                    onClick={() => requireEdit() && plan.removeAlliance(alliance.id)}
                    className="grid size-7 place-items-center text-muted disabled:opacity-30"
                  >
                    <X className="size-3.5" />
                  </button>
                </header>
                <ul className="h-40 overflow-y-auto border-t border-line">
                  {posts.length === 0 && <li className="px-2 py-2 text-xs text-muted">No outposts</li>}
                  {posts.map((o) => (
                    <li key={o.id} className="flex items-stretch">
                      <button
                        type="button"
                        onClick={() => focus(o.id)}
                        className="grid min-w-0 flex-1 grid-cols-[2.25rem_1fr] px-2 py-1 text-left"
                      >
                        <span className="text-xs font-semibold text-ink tabular-nums">Lv.{o.lv}</span>
                        <span className="min-w-0">
                          <span className="block truncate text-xs text-ink">{TYPES[o.type].name}</span>
                          <span className="block truncate text-xs text-accent">
                            {bonusOf(o)} · {o.x},{o.y}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${TYPES[o.type].name} from ${alliance.tag}`}
                        disabled={!canEdit}
                        onClick={() => requireEdit() && plan.clear(o.id)}
                        className="grid w-7 shrink-0 place-items-center text-muted disabled:opacity-30"
                      >
                        <X className="size-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
          {plan.ready && (
          <button
            type="button"
            onClick={() => requireEdit() && plan.addAlliance()}
            disabled={!canEdit || stale || plan.alliances.length >= MAX_ALLIANCES}
            className="grid w-24 shrink-0 place-items-center gap-1 text-xs text-muted disabled:opacity-40"
          >
            <Plus className="size-4" aria-hidden />
            Alliance
          </button>
          )}
          </div>
        </div>
      </section>
    </main>
  );
}

function ToolsMenu({
  className,
  saving,
  canSave,
  token,
  onToken,
  onExport,
  onImport,
  onSave,
}: {
  className?: string;
  saving: boolean;
  canSave: boolean;
  token: string;
  onToken: (value: string) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className={className} onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid size-8 place-items-center rounded-md border border-line bg-paper text-ink"
      >
        <Menu className="size-4" />
      </button>
      {open && (
        <div className="absolute top-9 right-0 w-44 rounded-md border border-line bg-paper p-1">
          <MenuRow
            onClick={() => {
              setOpen(false);
              onExport();
            }}
          >
            Export
          </MenuRow>
          <MenuRow onClick={() => fileRef.current?.click()}>Import</MenuRow>
          <MenuRow
            disabled={!canSave || saving}
            onClick={() => {
              if (saving || !canSave) return;
              onSave();
            }}
          >
            {saving ? "Saving…" : "Save online"}
          </MenuRow>
          <input
            type="password"
            value={token}
            onChange={(e) => onToken(e.target.value)}
            placeholder="GitHub token"
            aria-label="GitHub token"
            autoComplete="off"
            className="mt-1 h-8 w-full rounded-md border border-line bg-transparent px-2 text-xs text-ink md:hidden"
          />
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onImport(file);
          setOpen(false);
        }}
      />
    </div>
  );
}

function MenuRow({
  children,
  onClick,
  disabled,
}: {
  children: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="block h-8 w-full rounded-md px-2 text-left text-xs text-ink disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-7 shrink-0 rounded-md border px-2 text-xs ${
        active ? "border-accent bg-accent text-accent-ink" : "border-line text-muted"
      }`}
    >
      {children}
    </button>
  );
}
