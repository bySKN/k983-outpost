import { useEffect, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { ALLY_FILLS, OUTPOSTS, TYPES, bonusOf, shortBonus, type Outpost } from "@/lib/outposts";
import type { Alliance } from "@/lib/plan-store";

type Vb = [number, number, number, number];

const S = Math.SQRT1_2;
const FULL: Vb = [-960, -960, 1920, 1920];
const DIAMOND = 1696;
const PAD = 110;

function frame(width: number, height: number): Vb {
  if (width <= 0 || height <= 0 || width >= 768) return FULL;
  const vbW = DIAMOND + PAD * 2;
  const vbH = vbW * (height / width);
  const drop = (44 / height) * vbH;
  return [-vbW / 2, -vbH / 2 - drop, vbW, vbH];
}

function toScreen(gx: number, gy: number): [number, number] {
  return [S * (gx - gy), -S * (gx + gy - 1199)];
}

function centerOf(o: Outpost): [number, number] {
  return toScreen(o.x + 1.5, o.y + 1.5);
}

export function KingdomMap({
  owners,
  alliances,
  selected,
  labelId,
  visible,
  focusId,
  focusToken,
  onPick,
  onInspect,
  onHover,
}: {
  owners: Record<string, string>;
  alliances: Alliance[];
  selected: string | null;
  labelId: string | null;
  visible: (o: Outpost) => boolean;
  focusId: string | null;
  focusToken: number;
  onPick: (id: string) => void;
  onInspect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ vb: Vb; pts: { x: number; y: number }[]; moved: boolean } | null>(null);
  const pickWait = useRef<number | null>(null);
  const hoverRef = useRef<string | null>(null);
  const opened = useRef(false);
  const [vb, setVb] = useState<Vb>(FULL);
  const [fit, setFit] = useState(640);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [flash, setFlash] = useState("");
  const vbRef = useRef(vb);
  vbRef.current = vb;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const rect = svg.getBoundingClientRect();
      setFit(Math.max(1, Math.min(rect.width || 640, rect.height || 640)));
      if (!opened.current && rect.width > 0 && rect.height > 0) {
        opened.current = true;
        const next = frame(rect.width, rect.height);
        vbRef.current = next;
        setVb(next);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!focusId || focusToken === 0) return;
    const o = OUTPOSTS.find((item) => item.id === focusId);
    if (!o) return;
    const [sx, sy] = centerOf(o);
    setVb([sx - 180, sy - 180, 360, 360]);
  }, [focusToken, focusId]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = svgPoint(svg, e.clientX, e.clientY);
      setVb((cur) => zoomAt(cur, e.deltaY > 0 ? 1.18 : 1 / 1.18, p.x, p.y));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    const surface = surfaceRef.current;
    const blockTouch = (event: TouchEvent) => event.preventDefault();
    surface?.addEventListener("touchmove", blockTouch, { passive: false });
    return () => {
      svg.removeEventListener("wheel", onWheel);
      surface?.removeEventListener("touchmove", blockTouch);
    };
  }, []);

  const u = vb[2] / fit;
  const spots = OUTPOSTS.map((o) => {
    const [sx, sy] = centerOf(o);
    return { o, sx, sy, show: visible(o) };
  });
  const labeled = spots.find((s) => s.o.id === labelId) ?? null;

  function gapPx(index: number) {
    const a = spots[index];
    let near = Infinity;
    for (let j = 0; j < spots.length; j++) {
      if (j === index || !spots[j].show) continue;
      near = Math.min(near, Math.hypot(a.sx - spots[j].sx, a.sy - spots[j].sy));
    }
    return near / u;
  }

  function cancelPick() {
    if (pickWait.current == null) return;
    window.clearTimeout(pickWait.current);
    pickWait.current = null;
  }

  function arm(first: boolean) {
    const pts = [...ptrs.current.values()].slice(0, 2).map((p) => ({ x: p.x, y: p.y }));
    gesture.current = {
      vb: [...vbRef.current] as Vb,
      pts,
      moved: first ? false : true,
    };
  }

  function track() {
    const g = gesture.current;
    const surface = surfaceRef.current;
    if (!g || !surface || g.pts.length === 0) return;
    const rect = surface.getBoundingClientRect();
    const live = [...ptrs.current.values()].slice(0, 2);
    const k = Math.max(g.vb[2] / rect.width, g.vb[3] / rect.height);
    if (live.length < 2 || g.pts.length < 2) {
      const dx = live[0].x - g.pts[0].x;
      const dy = live[0].y - g.pts[0].y;
      if (dx * dx + dy * dy > 64) g.moved = true;
      if (!g.moved) return;
      const next: Vb = [g.vb[0] - dx * k, g.vb[1] - dy * k, g.vb[2], g.vb[3]];
      vbRef.current = next;
      setVb(next);
      return;
    }
    g.moved = true;
    const startGap = Math.hypot(g.pts[1].x - g.pts[0].x, g.pts[1].y - g.pts[0].y) || 1;
    const gap = Math.hypot(live[1].x - live[0].x, live[1].y - live[0].y) || 1;
    const mid0x = (g.pts[0].x + g.pts[1].x) / 2;
    const mid0y = (g.pts[0].y + g.pts[1].y) / 2;
    const mid1x = (live[0].x + live[1].x) / 2;
    const mid1y = (live[0].y + live[1].y) / 2;
    const ax = g.vb[0] + g.vb[2] / 2 + (mid0x - rect.left - rect.width / 2) * k;
    const ay = g.vb[1] + g.vb[3] / 2 + (mid0y - rect.top - rect.height / 2) * k;
    const w = Math.min(Math.max(g.vb[2] * (startGap / gap), 90), 4200);
    const h = g.vb[3] * (w / g.vb[2]);
    const k1 = Math.max(w / rect.width, h / rect.height);
    const next: Vb = [
      ax - w / 2 - (mid1x - rect.left - rect.width / 2) * k1,
      ay - h / 2 - (mid1y - rect.top - rect.height / 2) * k1,
      w,
      h,
    ];
    vbRef.current = next;
    setVb(next);
  }
  function hit(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return null;
    const p = svgPoint(svg, clientX, clientY);
    const reach = Math.max(14 * u, vbRef.current[2] / 70);
    let best: { id: string; d: number } | null = null;
    for (const o of OUTPOSTS) {
      if (!visible(o)) continue;
      const [sx, sy] = centerOf(o);
      const d = Math.hypot(sx - p.x, sy - p.y);
      if (d < reach && (!best || d < best.d)) best = { id: o.id, d };
    }
    return best?.id ?? null;
  }

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const field = document.createElement("textarea");
      field.value = value;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.left = "-9999px";
      document.body.appendChild(field);
      field.select();
      document.execCommand("copy");
      field.remove();
    }
    setFlash(`Copied ${label}`);
    setMenu(null);
    window.setTimeout(() => setFlash(""), 1400);
  }

  const picked = menu ? OUTPOSTS.find((o) => o.id === menu.id) : null;

  return (
    <div
      className="map-surface relative h-full min-h-0 cursor-grab touch-none overflow-hidden bg-map active:cursor-grabbing"
      ref={surfaceRef}
      onPointerDown={(e) => {
        const secondary = e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || (e.buttons & 2) === 2;
        if (secondary) {
          cancelPick();
          return;
        }
        if ((e.target as HTMLElement).closest("button")) return;
        e.preventDefault();
        surfaceRef.current?.setPointerCapture(e.pointerId);
        ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        setMenu(null);
        window.getSelection()?.removeAllRanges();
        arm(ptrs.current.size === 1);
      }}
      onPointerMove={(e) => {
        if (!ptrs.current.has(e.pointerId)) {
          if (e.pointerType !== "mouse" || ptrs.current.size > 0 || menu) return;
          const id = hit(e.clientX, e.clientY);
          if (id !== hoverRef.current) {
            hoverRef.current = id;
            onHover(id);
          }
          return;
        }
        ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (e.pointerType !== "mouse") onHover(null);
        track();
      }}
      onPointerUp={(e) => {
        if (!ptrs.current.has(e.pointerId)) return;
        const moved = gesture.current?.moved ?? false;
        ptrs.current.delete(e.pointerId);
        if (ptrs.current.size === 0) {
          gesture.current = null;
          if (!moved && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const id = hit(e.clientX, e.clientY);
            cancelPick();
            if (id) {
              pickWait.current = window.setTimeout(() => {
                pickWait.current = null;
                onPick(id);
              }, 0);
            }
          }
          return;
        }
        arm(false);
      }}
      onPointerCancel={(e) => {
        ptrs.current.delete(e.pointerId);
        if (ptrs.current.size === 0) gesture.current = null;
        else arm(false);
      }}
    >
      <svg
        ref={svgRef}
        role="img"
        aria-label="Kingdom map with outposts"
        viewBox={vb.join(" ")}
        preserveAspectRatio="xMidYMid meet"
        className="block h-full w-full select-none"
        onContextMenu={(e) => {
          e.preventDefault();
          cancelPick();
          const id = hit(e.clientX, e.clientY);
          if (!id) {
            setMenu(null);
            return;
          }
          onHover(id);
          onInspect(id);
          const rect = e.currentTarget.getBoundingClientRect();
          let x = e.clientX - rect.left;
          let y = e.clientY - rect.top;
          if (x > rect.width - 152) x = Math.max(8, rect.width - 152);
          if (y > rect.height - 80) y = Math.max(8, y - 80);
          setMenu({ id, x, y });
        }}
      >
        <g transform={`matrix(${S} ${-S} ${-S} ${-S} 0 ${1199 * S})`}>
          <image href={`${import.meta.env.BASE_URL}map/base.png`} x={0} y={0} width={1200} height={1200} preserveAspectRatio="none" className="map-pixel" />
        </g>
        <image
          href={`${import.meta.env.BASE_URL}map/castle.png`}
          x={toScreen(599.5, 599.5)[0] - 110}
          y={toScreen(599.5, 599.5)[1] - 110}
          width={220}
          height={220}
          pointerEvents="none"
        />
        {spots.map((s, index) => {
          const { o, sx, sy, show } = s;
          const owner = alliances.find((a) => a.id === owners[o.id]);
          const on = selected === o.id || labelId === o.id;
          if (!show) return null;
          const gap = gapPx(index);
          const r = Math.max(5, Math.min(15, gap * 0.26)) * u;
          const caption = show && (on || gap > 92);
          return (
            <g key={o.id} opacity={show ? 1 : 0.16}>
              {o.lv === 4 && show && (
                <circle cx={sx} cy={sy} r={r * 1.4} fill="none" stroke="var(--color-l4)" strokeWidth={Math.max(u, r * 0.12)} />
              )}
              <circle
                cx={sx}
                cy={sy}
                r={r}
                fill={owner ? ALLY_FILLS[owner.color] : "var(--color-panel)"}
                stroke={on ? "var(--color-accent)" : "var(--color-ink)"}
                strokeWidth={on ? Math.max(1.2 * u, r * 0.18) : Math.max(u, r * 0.1)}
              />
              <text
                x={sx}
                y={sy + r * 0.35}
                textAnchor="middle"
                fontSize={r * 0.95}
                fontWeight={700}
                fill={owner ? "var(--color-paper)" : "var(--color-ink)"}
              >
                {o.lv}
              </text>
              {caption && (
                <text
                  x={sx}
                  y={sy + r + 12 * u}
                  textAnchor="middle"
                  fontSize={11 * u}
                  fontWeight={700}
                  fill="var(--color-ink)"
                >
                  {shortBonus(o)}
                </text>
              )}
            </g>
          );
        })}
        {labeled && labeled.show && (
          <Plate
            outpost={labeled.o}
            owner={alliances.find((a) => a.id === owners[labeled.o.id])?.tag}
            u={u}
            at={[labeled.sx, labeled.sy]}
          />
        )}
      </svg>
      {picked && menu && (
        <div
          className="absolute z-20 w-36 overflow-hidden rounded-md border border-line bg-paper"
          style={{ left: menu.x, top: menu.y }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="block h-9 w-full px-3 text-left text-sm text-ink"
            onClick={() => copyValue(String(picked.x), `X ${picked.x}`)}
          >
            Copy X {picked.x}
          </button>
          <button
            type="button"
            className="block h-9 w-full border-t border-line px-3 text-left text-sm text-ink"
            onClick={() => copyValue(String(picked.y), `Y ${picked.y}`)}
          >
            Copy Y {picked.y}
          </button>
        </div>
      )}
      {flash && <p className="pointer-events-none absolute bottom-2 left-3 text-sm text-accent">{flash}</p>}
      <div
        className="pointer-events-none absolute bottom-2 left-1/2 z-10 flex -translate-x-1/2 gap-1 md:top-2 md:right-2 md:bottom-auto md:left-auto md:grid md:translate-x-0"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="zoom-btn pointer-events-auto grid place-items-center rounded-md border border-line bg-paper/90 text-ink"
          aria-label="Zoom in"
          onClick={() => setVb((cur) => zoomAt(cur, 1 / 1.35, cur[0] + cur[2] / 2, cur[1] + cur[3] / 2))}
        >
          <Plus className="size-4" />
        </button>
        <button
          type="button"
          className="zoom-btn pointer-events-auto grid place-items-center rounded-md border border-line bg-paper/90 text-ink"
          aria-label="Zoom out"
          onClick={() => setVb((cur) => zoomAt(cur, 1.35, cur[0] + cur[2] / 2, cur[1] + cur[3] / 2))}
        >
          <Minus className="size-4" />
        </button>
        <button
          type="button"
          className="zoom-btn pointer-events-auto grid place-items-center rounded-md border border-line bg-paper/90 text-ink"
          aria-label="Whole map"
          onClick={() => {
            const rect = surfaceRef.current?.getBoundingClientRect();
            const next = rect ? frame(rect.width, rect.height) : FULL;
            vbRef.current = next;
            setVb(next);
          }}
        >
          <Maximize2 className="size-4" />
        </button>
      </div>
    </div>
  );
}

function Plate({
  outpost,
  owner,
  u,
  at,
}: {
  outpost: Outpost;
  owner?: string;
  u: number;
  at: [number, number];
}) {
  const title = `${TYPES[outpost.type].name} · Lv. ${outpost.lv}`;
  const bonus = bonusOf(outpost);
  const who = owner ?? "Unassigned";
  const fs = 13 * u;
  const w = Math.max(title.length, bonus.length, who.length) * fs * 0.56 + fs;
  const h = fs * 3.15;
  const y = at[1] - h - 18 * u;
  return (
    <g transform={`translate(${at[0]} ${y})`} pointerEvents="none">
      <rect x={-w / 2} y={0} width={w} height={h} rx={fs * 0.28} fill="var(--color-paper)" stroke="var(--color-line)" strokeWidth={u} />
      <text x={0} y={fs * 1.05} textAnchor="middle" fontSize={fs} fontWeight={700} fill="var(--color-ink)">
        {title}
      </text>
      <text x={0} y={fs * 2.05} textAnchor="middle" fontSize={fs * 0.92} fontWeight={700} fill="var(--color-accent)">
        {bonus}
      </text>
      <text x={0} y={fs * 2.9} textAnchor="middle" fontSize={fs * 0.78} fill="var(--color-muted)">
        {who}
      </text>
    </g>
  );
}

function svgPoint(svg: SVGSVGElement, clientX: number, clientY: number) {
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  return pt.matrixTransform(ctm.inverse());
}

function zoomAt(vb: Vb, factor: number, u: number, v: number): Vb {
  const nw = Math.min(Math.max(vb[2] * factor, 90), 4200);
  const nh = vb[3] * (nw / vb[2]);
  const k = nw / vb[2];
  return [u - (u - vb[0]) * k, v - (v - vb[1]) * k, nw, nh];
}
