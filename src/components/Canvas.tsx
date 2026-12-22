import { useEffect, useMemo, useRef, useState } from 'react';
import { freePorts, KINDS, portNames, stackSize } from '../model/catalog';
import { BACKING, backingFor, HALO, ICONS } from '../model/icons';
import { canvasColors, PALETTES, mix } from '../model/theme';
import type { Device, DeviceKind, Item } from '../model/types';
import { overlayOf } from '../model/tunnels';
import { hasFaceplate } from '../model/faceplate';
import { connectable } from '../model/connectors';
import { box, childZones, contentBounds, contrastOn, defaultSize, drawOrder, foldView, innerBounds, keepsAspect, lineHeight, lockedSet, textWidth, MIN_H, MIN_W, NOTE_FONT, NOTE_PAD, wrapText, ZONE_COLORS, ZONE_HEAD, zoneContents } from '../model/items';
import { layout } from '../geometry/layout';
import { route, snapLabel } from '../geometry/route';
import { pickCable } from '../geometry/pick';
import { selItems, selOf, useStore, type Viewport, panelOpen } from '../store';
import { connect, toast } from '../ui/connect';
import { CanvasMenu, type MenuAt } from './CanvasMenu';
import { BackgroundFx, markFxBusy } from './BackgroundFx';
import { dims, PAPERS, printArea, READABLE, sheetRect, type Paper } from '../model/paper';
import { CUR } from '../ui/cursors';
import { KEYS } from '../ui/shortcuts';

export const DRAG_MIME = 'application/x-patchbay-kind';
import { MONO, SANS } from '../fonts/fonts';
import { uiScale } from '../ui/scale';
const gid = (p: string, id: string) => `${p}-${id.replace(/[^\w-]/g, '_')}`;
const S = 56 / 48;
const MIN_ZOOM = 0.2, MAX_ZOOM = 8;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

type Drag =
  | { kind: 'pan'; sx: number; sy: number; ox: number; oy: number }
  | { kind: 'nodes'; sx: number; sy: number; origin: Record<string, { x: number; y: number }>; items: Record<string, { x: number; y: number }>; moved: boolean; stack?: string }
  | { kind: 'resize'; id: string; edge: string; sx: number; sy: number; o: { x: number; y: number; w: number; h: number }; moved: boolean; inner: { x0: number; y0: number; x1: number; y1: number } | null }
  | { kind: 'draw'; type: 'zone' | 'shape'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'label'; id: string; sx: number; sy: number; ox: number; oy: number; dx: number; dy: number; w: number; h: number }
  | { kind: 'marquee'; x0: number; y0: number; x1: number; y1: number; add: string[]; addIt: string[] }
  | null;

/** Zoom controls for the top bar; set while the canvas is mounted. */
export const canvasApi = {
  zoomBy: (_f: number) => {},
  zoomTo: (_z: number) => {},
  fit: () => {},
  /** Select a device and glide the canvas to it. A device folded in a stack selects the stack instead. */
  reveal: (_id: string) => {},
  /** Glide the canvas to a link and select it. */
  revealLink: (_id: string) => {},
  /** Glide to a zone, shape or note and select it. */
  revealItem: (_id: string) => {},
  /** Where the mouse is on the canvas (world units), or null when it is elsewhere. */
  pointer: (): { x: number; y: number } | null => null,
  // Used by presentation mode, which drives the view from its own layer.
  /** The live pan and zoom, and where the canvas sits in the window. */
  view: () => ({ x: 0, y: 0, zoom: 1, left: 0, top: 0 }),
  /** Frame a box of the drawing. With `remember`, flyBack() returns to the view left behind. */
  flyTo: (_r: { x: number; y: number; w: number; h: number }, _o?: { pad?: number; ms?: number; remember?: boolean }) => {},
  flyBack: () => {},
  zoomAtPoint: (_f: number, _cx: number, _cy: number) => {},
  panBy: (_dx: number, _dy: number) => {},
  stop: () => {},
  /** Zones, shapes and notes as drawn. */
  items: (): Item[] => [],
};

type Box = { x: number; y: number; w: number; h: number };
const HANDLES: [string, number, number][] = [['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5]];
const EDGE_CURSOR: Record<string, string> = { n: CUR.ns, s: CUR.ns, e: CUR.ew, w: CUR.ew, nw: CUR.nwse, se: CUR.nwse, ne: CUR.nesw, sw: CUR.nesw };

/** New box for a resize drag. Square and circle keep equal sides; the edge opposite the handle stays put. */
function resized(o: Box, edge: string, dx: number, dy: number, aspect: boolean): Box {
  let { x, y, w, h } = o;
  if (edge.includes('e')) w = o.w + dx;
  if (edge.includes('w')) w = o.w - dx;
  if (edge.includes('s')) h = o.h + dy;
  if (edge.includes('n')) h = o.h - dy;
  w = Math.max(MIN_W, w); h = Math.max(MIN_H, h);
  if (aspect) {
    const side = edge.length === 2 ? Math.max(w, h) : edge === 'e' || edge === 'w' ? w : h;
    w = h = Math.max(MIN_W, side);
  }
  if (edge.includes('w')) x = o.x + o.w - w;
  if (edge.includes('n')) y = o.y + o.h - h;
  return { x, y, w, h };
}

/** A zone being resized keeps its contents inside: the dragged edges stop short of them. */
function keepAround(r: Box, edge: string, inner: { x0: number; y0: number; x1: number; y1: number } | null): Box {
  if (!inner) return r;
  let { x, y, w, h } = r;
  if (edge.includes('w') && x > inner.x0) { w += x - inner.x0; x = inner.x0; }
  if (edge.includes('n') && y > inner.y0) { h += y - inner.y0; y = inner.y0; }
  if (edge.includes('e') && x + w < inner.x1) w = inner.x1 - x;
  if (edge.includes('s') && y + h < inner.y1) h = inner.y1 - y;
  return { x, y, w, h };
}

export function Canvas({ svgRef }: { svgRef: React.RefObject<SVGSVGElement | null> }) {
  const d = useStore((s) => s.diagram);
  const lens = useStore((s) => s.lens);
  const theme = useStore((s) => s.canvasTheme ?? s.theme);
  const selection = useStore((s) => s.selection);
  const tool = useStore((s) => s.tool);
  const linkFrom = useStore((s) => s.linkFrom);
  const connectPick = useStore((s) => s.connectPick);
  const storeVp = useStore((s) => s.viewport);
  const expanded = useStore((s) => s.expanded);
  const highlightVlan = useStore((s) => s.highlightVlan);
  const perf = !!d.perfMode;
  const twinkle = useStore((s) => s.twinkle[s.theme]) && !perf;
  const editing = useStore((s) => s.editing);
  const shapeKind = useStore((s) => s.shapeKind);
  const P = PALETTES[theme];
  const [drag, setDrag] = useState<Drag>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [space, setSpace] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const lastPress = useRef<{ id: string; t: number; x: number; y: number } | null>(null);
  const world = useRef<SVGGElement>(null);
  const patterns = useRef<SVGElement[]>([]);

  // ---- viewport: applied straight to the DOM every frame, committed to the store when idle ----
  const vp = useRef<Viewport>(storeVp);
  const anim = useRef({ target: storeVp.zoom, ax: 0, ay: 0, panX: 0, panY: 0, raf: 0, idle: 0 });
  const paint = (v: Viewport) => {
    // Whole device pixels, so hairlines and text never land between two of them.
    const dpr = window.devicePixelRatio || 1, snap = (n: number) => Math.round(n * dpr) / dpr;
    const t = `translate(${snap(v.x)} ${snap(v.y)}) scale(${v.zoom})`;
    world.current?.setAttribute('transform', t);
    for (const p of patterns.current) p?.setAttribute('patternTransform', t);
  };
  const apply = (v: Viewport) => {
    vp.current = v;
    markFxBusy();
    paint(v);
    window.clearTimeout(anim.current.idle);
    anim.current.idle = window.setTimeout(() => useStore.getState().setViewport(vp.current), 160);
  };
  const tick = () => {
    const a = anim.current, v = vp.current;
    a.raf = 0;
    let { x, y, zoom } = v;
    if (a.panX || a.panY) { x -= a.panX; y -= a.panY; a.panX = a.panY = 0; }
    if (Math.abs(a.target - zoom) > 0.0005) {
      const z = Math.abs(a.target - zoom) < 0.002 ? a.target : zoom + (a.target - zoom) * 0.32;
      const k = z / zoom;
      x = a.ax - (a.ax - x) * k;
      y = a.ay - (a.ay - y) * k;
      zoom = z;
    }
    if (x !== v.x || y !== v.y || zoom !== v.zoom) apply({ x, y, zoom });
    if (Math.abs(a.target - zoom) > 0.0005) a.raf = requestAnimationFrame(tick);
  };
  const kick = () => { if (!anim.current.raf) anim.current.raf = requestAnimationFrame(tick); };
  const zoomAt = (target: number, ax: number, ay: number) => {
    Object.assign(anim.current, { target: clampZoom(target), ax, ay });
    kick();
  };

  // Outside changes (reset, opening a file) move the canvas too.
  useEffect(() => {
    const v = vp.current;
    if (storeVp.x !== v.x || storeVp.y !== v.y || storeVp.zoom !== v.zoom) {
      anim.current.target = storeVp.zoom;
      vp.current = storeVp;
      paint(storeVp);
    }
  }, [storeVp]);

  useEffect(() => {
    const center = () => { const r = wrap.current!.getBoundingClientRect(); return { x: r.width / 2, y: r.height / 2 }; };
    canvasApi.zoomBy = (f) => { const c = center(); zoomAt(anim.current.target * f, c.x, c.y); };
    canvasApi.zoomTo = (z) => { const c = center(); zoomAt(z, c.x, c.y); };
    canvasApi.fit = () => {
      const dd = useStore.getState().diagram;
      let bounds = contentBounds(dd);
      // Paper mode: the whole sheet comes into view too.
      if (dd.paper?.on) {
        const sr = sheetRect(dd.paper), m = 24;
        const sb = { minX: sr.x - m, minY: sr.y - m - 24, maxX: sr.x + sr.w + m, maxY: sr.y + sr.h + m };
        bounds = bounds ? { minX: Math.min(bounds.minX, sb.minX), minY: Math.min(bounds.minY, sb.minY), maxX: Math.max(bounds.maxX, sb.maxX), maxY: Math.max(bounds.maxY, sb.maxY) } : sb;
      }
      const el = wrap.current;
      if (!bounds || !el) return;
      const r = el.getBoundingClientRect();
      const { minX, maxX, minY, maxY } = bounds;
      const ui = uiScale(), right = (panelOpen(useStore.getState()) ? 340 : 80) * ui;
      const drawer = useStore.getState().tableOpen ? Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--drawer-h')) * ui || 0 : 0;
      const availH = r.height - 90 - drawer;
      const zoom = clampZoom(Math.min(2, (r.width - 100 - right) / (maxX - minX), availH / (maxY - minY)));
      anim.current.target = zoom;
      apply({ zoom, x: 90 + (r.width - 100 - right - (maxX - minX) * zoom) / 2 - minX * zoom, y: 24 + (availH - (maxY - minY) * zoom) / 2 - minY * zoom });
    };
  });

  const flight = useRef(0);
  const trail = useRef<Viewport[]>([]);
  useEffect(() => {
    const halt = () => { cancelAnimationFrame(flight.current); flight.current = 0; };
    const glideTo = (to: Viewport, ms: number) => {
      halt();
      const from = { ...vp.current }, t0 = performance.now();
      anim.current.target = to.zoom;
      if (!ms) { apply(to); return; }
      const step = (now: number) => {
        const k = Math.max(0, Math.min(1, (now - t0) / ms)), e = 1 - Math.pow(1 - k, 3);
        apply({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, zoom: from.zoom + (to.zoom - from.zoom) * e });
        if (k < 1) flight.current = requestAnimationFrame(step);
      };
      flight.current = requestAnimationFrame(step);
    };
    canvasApi.stop = () => { halt(); trail.current = []; };
    canvasApi.view = () => { const r = wrap.current?.getBoundingClientRect(); return { ...vp.current, left: r?.left ?? 0, top: r?.top ?? 0 }; };
    canvasApi.flyTo = (b, o = {}) => {
      const el = wrap.current;
      if (!el) return;
      const r = el.getBoundingClientRect(), pad = o.pad ?? 32;
      const zoom = clampZoom(Math.min(2, (r.width - pad * 2) / b.w, (r.height - pad * 2) / b.h));
      if (o.remember) trail.current.push({ x: vp.current.x, y: vp.current.y, zoom: vp.current.zoom });
      else trail.current = [];
      glideTo({ zoom, x: (r.width - b.w * zoom) / 2 - b.x * zoom, y: (r.height - b.h * zoom) / 2 - b.y * zoom }, o.ms ?? 320);
    };
    canvasApi.flyBack = () => { const to = trail.current.pop(); if (to) glideTo(to, 420); };
    canvasApi.zoomAtPoint = (f, cx, cy) => {
      const r = wrap.current?.getBoundingClientRect();
      if (!r) return;
      // Start from where we are if a flight was cut short.
      if (flight.current) { halt(); anim.current.target = vp.current.zoom; }
      zoomAt(anim.current.target * f, cx - r.left, cy - r.top);
    };
    canvasApi.panBy = (dx, dy) => { halt(); apply({ ...vp.current, x: vp.current.x + dx, y: vp.current.y + dy }); };
    canvasApi.items = () => viewItems.current;
  });

  // A page opened for the first time fits its content (an empty page starts at 100%).
  const fitNonce = useStore((s) => s.fitNonce);
  useEffect(() => {
    if (!fitNonce) return;
    const id = requestAnimationFrame(() => {
      if (contentBounds(useStore.getState().diagram)) canvasApi.fit();
      else { anim.current.target = 1; apply({ x: 0, y: 0, zoom: 1 }); }
    });
    return () => cancelAnimationFrame(id);
  }, [fitNonce]);

  // Keep the latest layout reachable from canvasApi.
  const viewRef = useRef<ReturnType<typeof layout> | null>(null);
  const viewItems = useRef<Item[]>([]);
  useEffect(() => {
    const glide = (x: number, y: number) => {
      const el = wrap.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const ui = uiScale(), right = panelOpen(useStore.getState()) ? 320 * ui : 0;
      const drawer = useStore.getState().tableOpen ? Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--drawer-h')) * ui || 0 : 0;
      const zoom = Math.max(vp.current.zoom, 0.9);
      const tx = (r.width - right) / 2 - x * zoom, ty = (r.height - drawer) / 2 - y * zoom;
      const from = { ...vp.current }, t0 = performance.now();
      anim.current.target = zoom;
      const step = (now: number) => {
        const k = Math.max(0, Math.min(1, (now - t0) / 320)), e = 1 - Math.pow(1 - k, 3);
        apply({ x: from.x + (tx - from.x) * e, y: from.y + (ty - from.y) * e, zoom: from.zoom + (zoom - from.zoom) * e });
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    canvasApi.reveal = (id) => {
      const st = useStore.getState();
      const v = viewRef.current;
      const stack = v?.stacks.find((x) => x.members.includes(id));
      if (stack) { st.select({ type: 'bundle', id: stack.id }); glide(stack.x, stack.y); return; }
      const dev = st.diagram.devices.find((x) => x.id === id);
      if (!dev) return;
      st.select({ type: 'devices', ids: [id] });
      glide(dev.x, dev.y);
    };
    canvasApi.revealLink = (id) => {
      const st = useStore.getState();
      const l = st.diagram.links.find((x) => x.id === id);
      const a = l && st.diagram.devices.find((x) => x.id === l.a), b = l && st.diagram.devices.find((x) => x.id === l.b);
      if (!l || !a || !b) return;
      st.select({ type: 'link', id });
      glide((a.x + b.x) / 2, (a.y + b.y) / 2);
    };
    canvasApi.pointer = () => pointer.current;
    canvasApi.revealItem = (id) => {
      const st = useStore.getState();
      const it = (st.diagram.items ?? []).find((x) => x.id === id);
      if (!it) return;
      const b = box(it);
      st.select({ type: 'devices', ids: [], items: [id] });
      glide(b.x + b.w / 2, b.y + b.h / 2);
    };
  });

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        zoomAt(anim.current.target * Math.exp(-e.deltaY * unit * 0.0022), e.clientX - r.left, e.clientY - r.top);
      } else {
        const horizontal = e.shiftKey && !e.deltaX;
        anim.current.panX += (horizontal ? e.deltaY : e.deltaX) * unit;
        anim.current.panY += (horizontal ? 0 : e.deltaY) * unit;
        kick();
      }
    };
    const down = (e: KeyboardEvent) => { if (e.code === 'Space' && !(e.target as HTMLElement).closest('input, textarea, select')) setSpace(true); };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') setSpace(false); };
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { el.removeEventListener('wheel', onWheel); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  const selIds = useMemo(() => new Set(selection?.type === 'devices' ? selection.ids : []), [selection]);
  const locked = useMemo(() => lockedSet(d), [d]);
  const selIts = useMemo(() => new Set(selItems(selection)), [selection]);
  const items = d.items ?? [];
  const selLink = selection?.type === 'link' ? selection.id : null;
  const selBundle = selection?.type === 'bundle' ? selection.id : null;
  const selConn = selection?.type === 'connector' ? selection.id : null;
  /** Devices and items plus the rest of their groups. */
  const expand = (ids: string[], its: string[] = []) => {
    const gids = new Set([...d.devices.filter((x) => ids.includes(x.id)), ...items.filter((x) => its.includes(x.id))].map((x) => x.groupId).filter(Boolean));
    if (!gids.size) return { ids, its };
    return {
      ids: [...new Set([...ids, ...d.devices.filter((x) => x.groupId && gids.has(x.groupId)).map((x) => x.id)])],
      its: [...new Set([...its, ...items.filter((x) => x.groupId && gids.has(x.groupId)).map((x) => x.id)])],
    };
  };
  /** Start positions for a move: the selection, plus whatever sits inside a selected zone. Locked things stay. */
  const origins = (ids: string[], its: string[]) => {
    const dev = new Set(ids), it = new Set(its);
    for (const z of items) if (it.has(z.id) && z.type === 'zone' && !locked.has(z.id)) {
      const c = zoneContents(d, z.id);
      c.devices.forEach((x) => dev.add(x));
      c.items.forEach((x) => it.add(x));
    }
    const origin: Record<string, { x: number; y: number }> = {}, io: Record<string, { x: number; y: number }> = {};
    for (const x of d.devices) if (dev.has(x.id) && !locked.has(x.id)) origin[x.id] = { x: x.x, y: x.y };
    for (const x of items) if (it.has(x.id) && !locked.has(x.id)) io[x.id] = { x: x.x, y: x.y };
    return { origin, items: io };
  };
  const dragLabel = drag?.kind === 'label' ? { id: drag.id, dx: drag.dx, dy: drag.dy } : null;
  // Collapsed zones: what is drawn (display only; the stored page never moves).
  const fv = useMemo(() => foldView(d), [d]);
  const show = fv.diagram;
  const shownItems = show.items ?? [];
  viewItems.current = shownItems;
  // Performance mode: while devices are being dragged, labels hold their place and are re-laid on release.
  const held = useRef<NonNullable<Parameters<typeof layout>[1]['quick']> | null>(null);
  const laid = useRef<typeof show.devices>([]);
  const quickDrag = perf && drag?.kind === 'nodes' && drag.moved;
  if (!quickDrag) held.current = null;
  else if (!held.current && viewRef.current) {
    const at = new Map(laid.current.map((x) => [x.id, x]));
    held.current = new Map(viewRef.current.labels.flatMap((l) => { const x = at.get(l.id); return x ? [[l.id, { dx: l.x - x.x, dy: l.y - x.y, align: l.align }] as const] : []; }));
  }
  const quick = held.current ?? undefined;
  const tracedDev = tool === 'trace' && selection?.type === 'devices' ? selection.ids[0] : undefined;
  const traced = useMemo(() => (tracedDev ? new Set(show.links.filter((l) => l.a === tracedDev || l.b === tracedDev).map((l) => l.id)) : undefined), [show, tracedDev]);
  const view = useMemo(
    () => layout(show, { lens, palette: P, selectedLink: selLink, traced, dragLabel, expanded, highlightVlan, folds: fv.folds, quick }),
    [show, fv, lens, P, selLink, traced, dragLabel?.id, dragLabel?.dx, dragLabel?.dy, expanded, highlightVlan, quick],
  );
  viewRef.current = view;
  laid.current = show.devices;
  /** A link or loom's paint: its gradient, or in performance mode one flat color. */
  const paintOf = (prefix: string, x: { id: string; stops: { color: string; opacity: number }[] }) => (perf ? x.stops[0].color : `url(#${gid(prefix, x.id)})`);
  const halo = (width: number) => (perf ? 0 : width);

  const toWorld = (cx: number, cy: number) => {
    const r = wrap.current!.getBoundingClientRect(), v = vp.current;
    return { x: (cx - r.left - v.x) / v.zoom, y: (cy - r.top - v.y) / v.zoom };
  };
  const snap = (v: number) => Math.round(v / (d.gridSize / 2)) * (d.gridSize / 2);
  const st = () => useStore.getState();
  const panning = (e: React.PointerEvent) => tool === 'pan' || space || e.button === 1;

  const startPan = (e: React.PointerEvent) => {
    wrap.current?.setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'pan', sx: e.clientX, sy: e.clientY, ox: vp.current.x, oy: vp.current.y });
  };

  const onBgDown = (e: React.PointerEvent) => {
    if (panning(e)) return startPan(e);
    if (e.button !== 0) return;
    st().setLinkFrom(null);
    if (connectPick) { st().setConnectPick(null); return; }
    if (editing) { st().setEditing(null); return; }
    const p = toWorld(e.clientX, e.clientY);
    if (tool !== 'select') { st().select(null); return; }
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const keep = additive ? [...selIds] : [], keepIt = additive ? [...selIts] : [];
    if (!keep.length && !keepIt.length) st().select(null);
    wrap.current?.setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'marquee', x0: p.x, y0: p.y, x1: p.x, y1: p.y, add: keep, addIt: keepIt });
  };

  /** Zone, shape and note tools draw wherever you press, even on top of a device or cable. */
  const onDownCapture = (e: React.PointerEvent) => {
    if (tool !== 'zone' && tool !== 'shape' && tool !== 'note') return;
    if (panning(e) || e.button !== 0 || (e.target as HTMLElement).closest?.('.item-editor')) return;
    e.stopPropagation();
    if (st().pageLocked()) return;
    if (editing) st().setEditing(null);
    const p = toWorld(e.clientX, e.clientY);
    if (tool === 'note') {
      const sz = defaultSize('note');
      const id = st().addItem({ type: 'note', x: snap(p.x), y: snap(p.y - 12), w: sz.w, h: sz.h, text: '', size: 'm' });
      st().setTool('select');
      e.preventDefault();  // keep focus for the editor that opens next
      if (id) st().setEditing(id);
      return;
    }
    wrap.current?.setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'draw', type: tool, x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };

  /** A click with the link tool: two devices make a cable; anything with a note or shape makes a connector. */
  const linkPick = (id: string) => {
    if (!linkFrom) { st().setLinkFrom(id); return; }
    if (linkFrom === id) return;
    const devs = new Map(st().diagram.devices.map((x) => [x.id, x]));
    const A = devs.get(linkFrom), B = devs.get(id);
    if (!A || !B) st().addConnector(linkFrom, id);
    else if (!st().addLink(linkFrom, id) && !st().pageLocked()) {
      // Out of ports: say which end, so a full AP or camera doesn't look like a dead click.
      const full = !freePorts(A, st().diagram.links, undefined, B).length ? A : B;
      toast(`${full.hostname || KINDS[full.kind].label} has no free ports (${portNames(full).join(', ')}).`);
    }
    st().setLinkFrom(null);
  };

  const onNodeDown = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    if (panning(e)) return startPan(e);
    if (e.button !== 0) return;
    // Waiting for the hub of "connect many": this click picks it.
    if (connectPick) { if (!connectPick.includes(id)) connect(id); return; }
    if (tool === 'link') { linkPick(id); return; }
    // Tracing: a click on a device lights everything cabled to it.
    if (tool === 'trace') { st().select({ type: 'devices', ids: [id] }); return; }
    if (tool !== 'select') return;
    // Like items below: the drag's pointer capture swallows dblclick, so two quick presses count as one.
    const now = performance.now(), last = lastPress.current;
    lastPress.current = { id, t: now, x: e.clientX, y: e.clientY };
    if (last && last.id === id && now - last.t < 450 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6 && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      lastPress.current = null;
      st().select({ type: 'devices', ids: [id] });
      if (hasFaceplate(d.devices.find((x) => x.id === id))) st().setFaceplate(id);
      return;
    }
    pick(e, [id], []);
  };

  /** Select (or Shift-toggle) a device or item with its group, then start moving everything selected. */
  const pick = (e: React.PointerEvent, ids: string[], its: string[]) => {
    const unit = expand(ids, its);
    const on = ids.length ? selIds.has(ids[0]) : selIts.has(its[0]);
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      const nIds = on ? [...selIds].filter((x) => !unit.ids.includes(x)) : [...new Set([...selIds, ...unit.ids])];
      const nIts = on ? [...selIts].filter((x) => !unit.its.includes(x)) : [...new Set([...selIts, ...unit.its])];
      st().select(selOf(nIds, nIts));
      return;
    }
    // Clicking a group member picks the whole group; double-click picks just the one.
    const devs = on ? [...selIds] : unit.ids, its2 = on ? [...selIts] : unit.its;
    if (!on) st().select(selOf(devs, its2));
    if (st().pageLocked()) return;
    const o = origins(devs, its2);
    if (!Object.keys(o.origin).length && !Object.keys(o.items).length) return;
    wrap.current?.setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'nodes', sx: e.clientX, sy: e.clientY, origin: o.origin, items: o.items, moved: false });
  };

  const onItemDown = (e: React.PointerEvent, it: Item) => {
    e.stopPropagation();
    if (panning(e)) return startPan(e);
    if (e.button !== 0 || connectPick) return;
    if (tool === 'link' && connectable(it)) { linkPick(it.id); return; }
    if (tool !== 'select') return;
    if (editing && editing !== it.id) st().setEditing(null);
    // Pointer capture (taken for the drag) swallows dblclick, and pointerdown carries no click count, so two quick presses on the same spot count as a double-click.
    const now = performance.now(), last = lastPress.current;
    lastPress.current = { id: it.id, t: now, x: e.clientX, y: e.clientY };
    if (last && last.id === it.id && now - last.t < 450 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6 && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      lastPress.current = null;
      e.preventDefault();  // keep focus for the editor that opens next
      startEdit(it);
      return;
    }
    pick(e, [], [it.id]);
  };

  const onHandleDown = (e: React.PointerEvent, it: Item, edge: string) => {
    e.stopPropagation();
    if (e.button !== 0 || st().pageLocked() || locked.has(it.id)) return;
    wrap.current?.setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'resize', id: it.id, edge, sx: e.clientX, sy: e.clientY, o: box(it), moved: false, inner: it.type === 'zone' ? innerBounds(d, it.id) : null });
  };

  const startEdit = (it: Item) => {
    if (tool !== 'select' || locked.has(it.id) || st().pageLocked()) return;
    st().select({ type: 'devices', ids: [], items: [it.id] });
    st().checkpoint();
    st().setEditing(it.id);
  };

  /** A stacked loom: click selects it (and fans it out in Physical); dragging moves every device inside. */
  const onStackDown = (e: React.PointerEvent, id: string, members: string[]) => {
    e.stopPropagation();
    if (panning(e)) return startPan(e);
    if (tool === 'trace' && e.button === 0) { st().select({ type: 'bundle', id }); return; }
    if (e.button !== 0 || tool !== 'select') return;
    const origin: Record<string, { x: number; y: number }> = {};
    for (const dev of d.devices) if (members.includes(dev.id) && !locked.has(dev.id)) origin[dev.id] = { x: dev.x, y: dev.y };
    st().select({ type: 'bundle', id });
    wrap.current?.setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'nodes', sx: e.clientX, sy: e.clientY, origin, items: {}, moved: false, stack: id });
  };

  const onLabelDown = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    if (panning(e)) return startPan(e);
    if (tool === 'trace' && e.button === 0) { st().select({ type: 'devices', ids: [id] }); return; }
    if (tool !== 'select' || e.button !== 0) return;
    const dev = show.devices.find((x) => x.id === id)!;
    const lb = view.labels.find((x) => x.id === id)!;
    st().select({ type: 'devices', ids: [id] });
    wrap.current?.setPointerCapture?.(e.pointerId);
    const ox = lb.x - dev.x, oy = lb.y - dev.y;
    setDrag({ kind: 'label', id, sx: e.clientX, sy: e.clientY, ox, oy, dx: ox, dy: oy, w: lb.w, h: lb.h });
  };

  const onMove = (e: React.PointerEvent) => {
    pointer.current = toWorld(e.clientX, e.clientY);
    if ((tool === 'link' && linkFrom) || connectPick) setCursor(toWorld(e.clientX, e.clientY));
    if (!drag) return;
    if (drag.kind === 'pan') {
      apply({ ...vp.current, x: drag.ox + (e.clientX - drag.sx), y: drag.oy + (e.clientY - drag.sy) });
      return;
    }
    if (drag.kind === 'marquee' || drag.kind === 'draw') {
      const p = toWorld(e.clientX, e.clientY);
      setDrag({ ...drag, x1: p.x, y1: p.y });
      return;
    }
    const z = vp.current.zoom;
    const dx = (e.clientX - drag.sx) / z, dy = (e.clientY - drag.sy) / z;
    if (drag.kind === 'nodes') {
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      if (!drag.moved) { st().checkpoint(); setDrag({ ...drag, moved: true }); }
      const pos: Record<string, { x: number; y: number }> = {}, ipos: Record<string, { x: number; y: number }> = {};
      for (const [id, o] of Object.entries(drag.origin)) pos[id] = { x: o.x + dx, y: o.y + dy };
      for (const [id, o] of Object.entries(drag.items)) ipos[id] = { x: o.x + dx, y: o.y + dy };
      markFxBusy();
      st().moveDevices(pos, false, ipos);
    } else if (drag.kind === 'resize') {
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 2) return;
      if (!drag.moved) { st().checkpoint(); setDrag({ ...drag, moved: true }); }
      const it = items.find((x) => x.id === drag.id);
      if (!it) return;
      const r = keepAround(resized(drag.o, drag.edge, dx, dy, keepsAspect(it)), drag.edge, drag.inner);
      st().updateItem(drag.id, it.type === 'note' ? { x: r.x, w: r.w } : r, false);
    } else setDrag({ ...drag, dx: drag.ox + dx, dy: drag.oy + dy });
  };

  const onUp = () => {
    if (drag?.kind === 'nodes' && drag.stack && !drag.moved && lens === 'physical') st().toggleExpanded(drag.stack, true);
    if (drag?.kind === 'nodes' && drag.moved) {
      const pos: Record<string, { x: number; y: number }> = {}, ipos: Record<string, { x: number; y: number }> = {};
      for (const dev of st().diagram.devices) if (drag.origin[dev.id]) pos[dev.id] = { x: snap(dev.x), y: snap(dev.y) };
      for (const it of st().diagram.items ?? []) if (drag.items[it.id]) ipos[it.id] = { x: snap(it.x), y: snap(it.y) };
      st().moveDevices(pos, false, ipos);
      if (!drag.stack) st().settleMoved(Object.keys(drag.origin), Object.keys(drag.items));
    }
    if (drag?.kind === 'resize' && drag.moved) {
      const it = st().diagram.items?.find((x) => x.id === drag.id);
      if (it) st().updateItem(it.id, it.type === 'note' ? { x: snap(it.x), w: snap(it.w) } : { x: snap(it.x), y: snap(it.y), w: snap(it.w), h: snap(it.h) }, false);
      if (it) st().settleMoved([], [it.id], 'resize');
    }
    if (drag?.kind === 'draw') {
      let x = Math.min(drag.x0, drag.x1), y = Math.min(drag.y0, drag.y1), w = Math.abs(drag.x1 - drag.x0), h = Math.abs(drag.y1 - drag.y0);
      const sk = drag.type === 'shape' ? shapeKind : undefined;
      // A click (no real drag) drops a default-size box centred on the click.
      if (w < 12 && h < 12) { const sz = defaultSize(drag.type, sk); w = sz.w; h = sz.h; x = drag.x0 - w / 2; y = drag.y0 - h / 2; }
      if (sk === 'square' || sk === 'circle') w = h = Math.max(w, h);
      w = Math.max(MIN_W, snap(w)); h = Math.max(MIN_H, snap(h));
      const zoneN = items.filter((z) => z.type === 'zone').length + 1;
      const id = st().addItem(drag.type === 'zone'
        ? { type: 'zone', x: snap(x), y: snap(y), w, h, text: `Zone ${zoneN}`, color: ZONE_COLORS[(zoneN - 1) % ZONE_COLORS.length] }
        : { type: 'shape', shape: sk, x: snap(x), y: snap(y), w, h, fill: 'none' });
      st().setTool('select');
      if (id) st().settleMoved([], [id]);
      // A new zone asks for its name straight away.
      if (id && drag.type === 'zone') st().setEditing(id);
    }
    if (drag?.kind === 'label' && (drag.dx !== drag.ox || drag.dy !== drag.oy)) st().setLabel(drag.id, snapLabel({ x: drag.dx, y: drag.dy }, drag.w, drag.h));
    if (drag?.kind === 'marquee') {
      const x0 = Math.min(drag.x0, drag.x1), x1 = Math.max(drag.x0, drag.x1), y0 = Math.min(drag.y0, drag.y1), y1 = Math.max(drag.y0, drag.y1);
      if (x1 - x0 > 3 || y1 - y0 > 3) {
        const inBox = (p: { x: number; y: number }) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
        const hit = expand([
          ...show.devices.filter((v) => !view.hidden.has(v.id) && inBox(v)).map((v) => v.id),
          ...view.stacks.filter(inBox).flatMap((sk) => sk.members),
        ], shownItems.filter((it) => { const b = box(it); return inBox(b) && inBox({ x: b.x + b.w, y: b.y + b.h }); }).map((it) => it.id));
        st().select(selOf([...new Set([...drag.add, ...hit.ids])], [...new Set([...drag.addIt, ...hit.its])]));
      }
    }
    setDrag(null);
  };

  /** Right-click: what is under the pointer gets selected (unless already part of the selection), then the menu opens. */
  const onContext = (e: React.MouseEvent) => {
    e.preventDefault();
    if (tool === 'trace' || (e.target as HTMLElement).closest?.('.item-editor')) return;
    if (editing) st().setEditing(null);
    const el = e.target as Element;
    const devId = el.closest?.('[data-dev]')?.getAttribute('data-dev');
    const itId = el.closest?.('[data-item]')?.getAttribute('data-item');
    const linkId = el.closest?.('[data-link]')?.getAttribute('data-link');
    const loomId = el.closest?.('[data-loom]')?.getAttribute('data-loom');
    const conId = el.closest?.('[data-conn]')?.getAttribute('data-conn');
    if (devId && !selIds.has(devId)) { const u = expand([devId]); st().select(selOf(u.ids, u.its)); }
    else if (itId && !selIts.has(itId)) { const u = expand([], [itId]); st().select(selOf(u.ids, u.its)); }
    else if (conId) st().select({ type: 'connector', id: conId });
    else if (linkId) { const w = toWorld(e.clientX, e.clientY); st().select({ type: 'link', id: pickCable(view.links, w, linkId) }); }
    else if (loomId) st().select({ type: 'bundle', id: loomId });
    else if (!devId && !itId) st().select(null);
    const p = toWorld(e.clientX, e.clientY);
    setMenu({ x: e.clientX, y: e.clientY, wx: p.x, wy: p.y });
  };

  const onDrop = (e: React.DragEvent) => {
    const kind = e.dataTransfer.getData(DRAG_MIME) as DeviceKind;
    if (!kind) return;
    e.preventDefault();
    const p = toWorld(e.clientX, e.clientY);
    const id = st().addDevice(kind, snap(p.x), snap(p.y));
    if (id) st().settleMoved([id], []);
  };

  const g = d.gridSize;
  const C = canvasColors(d.canvasColors, theme, d.background);
  const bgFill = C.canvas;
  const dark = theme === 'dark';
  const fromItem = linkFrom ? shownItems.find((x) => x.id === linkFrom) : undefined;
  const fromBox = fromItem && box(fromItem);
  const from = fromBox ? { x: fromBox.x + fromBox.w / 2, y: fromBox.y + fromBox.h / 2 } : linkFrom ? d.devices.find((x) => x.id === linkFrom) : null;
  const grabbing = drag?.kind === 'pan' || (drag?.kind === 'nodes' && drag.moved) || drag?.kind === 'label';
  const cursorStyle = grabbing ? CUR.grab : tool === 'pan' || space ? CUR.hand : connectPick ? CUR.pick : tool === 'link' ? CUR.link
    : tool === 'zone' ? CUR.zone : tool === 'shape' ? CUR.shape : tool === 'note' ? CUR.text : tool === 'device' ? CUR.device : drag?.kind === 'resize' ? EDGE_CURSOR[drag.edge] : CUR.select;
  /** Things under the pointer follow the canvas cursor while panning, dragging or using a drawing tool. */
  const over = (lk: boolean) => (grabbing || space || tool === 'pan' || drag?.kind === 'resize' || (tool !== 'select' && tool !== 'device') ? 'inherit' : lk ? CUR.locked : CUR.move);
  const v0 = vp.current;
  const pt = `translate(${v0.x} ${v0.y}) scale(${v0.zoom})`;
  const patRef = (i: number) => (el: SVGElement | null) => { if (el) patterns.current[i] = el; };
  const marquee = drag?.kind === 'marquee' ? drag : null;
  // Dashed outline around each group whose members are all selected.
  const groupBoxes: { id: string; x: number; y: number; w: number; h: number }[] = [];
  for (const grp of new Set([...d.devices, ...items].map((x) => x.groupId).filter(Boolean) as string[])) {
    const m = show.devices.filter((x) => x.groupId === grp && !view.hidden.has(x.id)), mi = shownItems.filter((x) => x.groupId === grp);
    if (!m.length && !mi.length) continue;
    if (!m.every((x) => selIds.has(x.id)) || !mi.every((x) => selIts.has(x.id))) continue;
    const bs = [...m.map((x) => ({ x: x.x - 44, y: x.y - 44, w: 88, h: 88 })), ...mi.map((x) => { const b = box(x); return { x: b.x - 10, y: b.y - 10, w: b.w + 20, h: b.h + 20 }; })];
    const x0 = Math.min(...bs.map((b) => b.x)), x1 = Math.max(...bs.map((b) => b.x + b.w));
    const y0 = Math.min(...bs.map((b) => b.y)), y1 = Math.max(...bs.map((b) => b.y + b.h));
    groupBoxes.push({ id: grp, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }
  const order = drawOrder(shownItems);
  /** The collapse button is the zone's own top-right corner, cut off by a thin divider (a pill's right cap when collapsed). */
  const zoneBtn = (z: Item, head: number, pill = false) => {
    const kids = childZones(items, items.find((x) => x.id === z.id) ?? z);
    const folded = kids.length ? kids.every((k) => k.collapsed) : !!z.collapsed;
    const label = kids.length ? (folded ? 'Expand the zones inside' : 'Collapse the zones inside') : folded ? 'Expand zone' : 'Collapse zone';
    const c = z.color || ZONE_COLORS[0];
    const T = Math.min(ZONE_HEAD, head), x0 = z.x + z.w - T, x1 = z.x + z.w, y0 = z.y;
    const shape = pill ? `M${x0} ${y0}H${x1 - T / 2}a${T / 2} ${T / 2} 0 0 1 0 ${T}H${x0}Z` : `M${x0} ${y0}H${x1 - 18}a18 18 0 0 1 18 18V${y0 + T}H${x0}Z`;
    const cx = x0 + T / 2, cy = y0 + T / 2;
    return (
      <g className="zone-tab" data-export="skip" style={{ cursor: over(false) === 'inherit' ? 'inherit' : CUR.select }} onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0 && tool === 'select') st().toggleZone(z.id); }}>
        <title>{label}</title>
        <path className="zone-tab-bg" d={shape} fill={c} />
        <path d={pill ? `M${x0} ${y0}V${y0 + T}` : `M${x0} ${y0}V${y0 + T}H${x1}`} fill="none" stroke={c} strokeOpacity={dark ? 0.55 : 0.5} strokeWidth={1.25} vectorEffect="non-scaling-stroke" pointerEvents="none" />
        <path d={folded ? `M${cx - 4} ${cy - 2}l4 4 4-4` : `M${cx - 4} ${cy + 2}l4-4 4 4`} fill="none" stroke={P.text} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
        {kids.length > 0 && <path d={`M${cx - 4} ${cy + (folded ? 5 : -5)}h8`} stroke={P.text} strokeOpacity={0.5} strokeWidth={1.4} strokeLinecap="round" pointerEvents="none" />}
      </g>
    );
  };
  const zoom = v0.zoom;
  const ink = (c?: string) => c || P.text;
  const zoneTint = dark ? 0.09 : 0.06;
  /** Accent outline (and resize handles when it is the only thing selected) for a selected item. */
  const itemChrome = (it: Item) => {
    if (!selIts.has(it.id)) return null;
    const b = box(it), pad = it.type === 'note' ? 4 : 3;
    const solo = selIts.size === 1 && !selIds.size && !it.locked && !it.collapsed && editing !== it.id;
    const hs = 8 / zoom;
    const handles = it.type === 'note' ? HANDLES.filter(([e]) => e === 'e' || e === 'w') : HANDLES;
    return (
      <g key={'sel-' + it.id} data-export="skip">
        <rect x={b.x - pad} y={b.y - pad} width={b.w + pad * 2} height={b.h + pad * 2} rx={it.type === 'zone' ? 20 : 8} fill="none" stroke={P.accent}
          strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeDasharray={it.locked ? '5 4' : undefined} pointerEvents="none" />
        {solo && handles.map(([edge, fx, fy]) => (
          <rect key={edge} x={b.x + b.w * fx - hs / 2} y={b.y + b.h * fy - hs / 2} width={hs} height={hs} rx={2 / zoom} fill={bgFill} stroke={P.accent}
            strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ cursor: EDGE_CURSOR[edge] }} onPointerDown={(e) => onHandleDown(e, it, edge)} />
        ))}
      </g>
    );
  };
  const draft = drag?.kind === 'draw' ? drag : null;
  // A selected tunnel rings the carrier clouds it rides on.
  const tun = selLink ? d.links.find((l) => l.id === selLink && l.tunnel) : undefined;
  const via = tun && overlayOf(d, tun)?.via;
  const under = new Set<Device['id'] | undefined>(tun && via ? [via[tun.a], via[tun.b]] : []);
  const underColor = view.links.find((l) => l.id === selLink)?.stops[0].color;

  return (
    <div ref={wrap} className="canvas" style={{ cursor: cursorStyle }} onPointerDownCapture={onDownCapture} onPointerMove={onMove} onPointerUp={onUp}
      onPointerLeave={() => { pointer.current = null; }} onContextMenu={onContext}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) e.preventDefault(); }} onDrop={onDrop}>
      <svg ref={svgRef} width="100%" height="100%" style={{ display: 'block', color: P.glyph, '--hover-fill': P.hoverFill, '--hover-line': P.muted } as React.CSSProperties}
        fontFamily={SANS}>
        <defs>
          <pattern ref={patRef(0)} id="bg-dots" width={g} height={g} patternUnits="userSpaceOnUse" patternTransform={pt}>
            <circle cx={g / 2} cy={g / 2} r={0.85} fill={C.dot} />
          </pattern>
          <pattern ref={patRef(1)} id="bg-grid" width={g} height={g} patternUnits="userSpaceOnUse" patternTransform={pt}>
            <path d={`M${g} 0H0V${g}`} fill="none" stroke={C.minor} vectorEffect="non-scaling-stroke" />
          </pattern>
          <pattern ref={patRef(2)} id="bg-blueprint" width={g * 5} height={g * 5} patternUnits="userSpaceOnUse" patternTransform={pt}>
            {[1, 2, 3, 4].map((i) => <path key={i} d={`M${g * i} 0V${g * 5}M0 ${g * i}H${g * 5}`} stroke={C.minor} vectorEffect="non-scaling-stroke" />)}
            <path d={`M${g * 5} 0H0V${g * 5}`} fill="none" stroke={C.major} vectorEffect="non-scaling-stroke" />
          </pattern>
          {/* Barely-there depth: the pattern fades toward the edges and the canvas gets a soft radial wash. */}
          <radialGradient id="pattern-fade" cx="50%" cy="45%" r="75%">
            <stop offset="0" stopColor="#fff" />
            <stop offset=".55" stopColor="#fff" stopOpacity={0.9} />
            <stop offset="1" stopColor="#fff" stopOpacity={0.55} />
          </radialGradient>
          <mask id="pattern-mask" maskContentUnits="objectBoundingBox">
            <rect width="1" height="1" fill="url(#pattern-fade)" />
          </mask>
          <radialGradient id="canvas-wash" cx="50%" cy="42%" r="80%">
            <stop offset="0" stopColor={dark ? '#7DD3FC' : '#FFFFFF'} stopOpacity={dark ? 0.035 : 0.3} />
            <stop offset=".6" stopColor={dark ? '#7DD3FC' : '#FFFFFF'} stopOpacity={0} />
            <stop offset="1" stopColor="#000" stopOpacity={dark ? 0.14 : 0.035} />
          </radialGradient>
          {!perf && view.trunks.map((t) => (
            <linearGradient key={t.id} id={gid('tg', t.id)} gradientUnits="userSpaceOnUse" x1={t.g.x1} y1={t.g.y1} x2={t.g.x2} y2={t.g.y2}>
              {t.stops.map((s, i) => <stop key={i} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />)}
            </linearGradient>
          ))}
          {!perf && view.links.map((l) => (
            <linearGradient key={l.id} id={gid('lg', l.id)} gradientUnits="userSpaceOnUse" x1={l.g.x1} y1={l.g.y1} x2={l.g.x2} y2={l.g.y2}>
              {l.stops.map((s, i) => <stop key={i} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />)}
            </linearGradient>
          ))}
        </defs>
        <rect data-export="background" width="100%" height="100%" fill={bgFill} onPointerDown={onBgDown} />
        {!perf && <rect data-export="skip" width="100%" height="100%" fill="url(#canvas-wash)" pointerEvents="none" />}
        {d.background !== 'plain' && <rect data-export="skip" width="100%" height="100%" fill={`url(#bg-${d.background})`} mask={perf ? undefined : 'url(#pattern-mask)'} pointerEvents="none" />}
        {twinkle && <BackgroundFx kind={d.background} g={g} dark={dark} vpRef={vp} line={dark ? '#93C5FD' : '#2563EB'} />}
        <g ref={world} data-world transform={pt}>
          {d.paper?.on && <PaperSheet paper={d.paper} zoom={zoom} dark={dark} muted={P.muted} accent={P.accent} />}
          {order.zones.filter((z) => !z.collapsed).map((z) => {
            const c = z.color || ZONE_COLORS[0];
            return (
              <g key={z.id} data-item={z.id}>
                <rect x={z.x} y={z.y} width={z.w} height={z.h} rx={18} fill={c} fillOpacity={zoneTint} stroke={c} strokeOpacity={dark ? 0.55 : 0.5} strokeWidth={1.25} pointerEvents="none" />
                {/* Grab the zone by its header strip or its edge; the inside stays free for marquee selection. */}
                <rect x={z.x} y={z.y} width={z.w} height={z.h} rx={18} fill="none" stroke="transparent" strokeWidth={10 / zoom} data-export="skip"
                  style={{ pointerEvents: 'stroke', cursor: over(locked.has(z.id)) }} onPointerDown={(e) => onItemDown(e, z)} />
              </g>
            );
          })}
          {order.shapes.map((sh) => {
            const c = ink(sh.color);
            const fill = sh.fill === 'solid' ? c : sh.fill === 'tint' ? c : 'none';
            const fo = sh.fill === 'solid' ? (dark ? 0.75 : 0.85) : sh.fill === 'tint' ? 0.12 : 0;
            const common = { fill, fillOpacity: fo, stroke: c, strokeWidth: 2, strokeDasharray: sh.dash ? '8 6' : undefined, strokeLinejoin: 'round' as const };
            const el = sh.shape === 'circle' ? <ellipse cx={sh.x + sh.w / 2} cy={sh.y + sh.h / 2} rx={sh.w / 2} ry={sh.h / 2} {...common} />
              : sh.shape === 'triangle' ? <path d={`M${sh.x + sh.w / 2} ${sh.y}L${sh.x + sh.w} ${sh.y + sh.h}H${sh.x}Z`} {...common} />
              : <rect x={sh.x} y={sh.y} width={sh.w} height={sh.h} rx={Math.min(12, sh.w / 6, sh.h / 6)} {...common} />;
            const hitStroke = (sh.fill === 'none' || !sh.fill) && tool !== 'link';
            const lines = sh.text ? wrapText(sh.text, sh.w - 20, 13, true) : [];
            const ty = sh.y + (sh.shape === 'triangle' ? sh.h * 0.68 : sh.h / 2) - ((lines.length - 1) * lineHeight(13)) / 2 + 4.5;
            return (
              <g key={sh.id} data-item={sh.id} style={{ cursor: over(locked.has(sh.id)) }} onPointerDown={(e) => onItemDown(e, sh)}>
                {el}
                {/* An outline-only shape is picked by its edge, so the area inside stays clickable. */}
                <g data-export="skip" style={{ pointerEvents: hitStroke ? 'stroke' : 'all' }} opacity={0}>
                  {sh.shape === 'circle' ? <ellipse cx={sh.x + sh.w / 2} cy={sh.y + sh.h / 2} rx={sh.w / 2} ry={sh.h / 2} fill="#000" stroke="#000" strokeWidth={12 / zoom} />
                    : sh.shape === 'triangle' ? <path d={`M${sh.x + sh.w / 2} ${sh.y}L${sh.x + sh.w} ${sh.y + sh.h}H${sh.x}Z`} fill="#000" stroke="#000" strokeWidth={12 / zoom} />
                    : <rect x={sh.x} y={sh.y} width={sh.w} height={sh.h} fill="#000" stroke="#000" strokeWidth={12 / zoom} />}
                </g>
                {editing !== sh.id && lines.map((ln, i) => (
                  <text key={i} x={sh.x + sh.w / 2} y={ty + i * lineHeight(13)} textAnchor="middle" fontSize={13} fontWeight={650} pointerEvents="none"
                    fill={sh.fill === 'solid' ? bgFill : P.text}>{ln}</text>
                ))}
              </g>
            );
          })}
          {view.links.map((l) => {
            const sel = selLink === l.id;
            return (
              <g key={l.id} data-link={l.foldOf ? undefined : l.id} data-loom={l.foldOf} opacity={l.dim ? 0.14 : l.tube?.ghost && !sel ? 0.32 : 1} style={perf ? undefined : { transition: 'opacity .2s' }}>
                {sel && <path d={l.d} stroke={P.accent} strokeWidth={l.width + 12} opacity={0.3} fill="none" strokeLinecap="round" data-export="skip" />}
                {l.casing && <path d={l.d} stroke={l.casing.color} strokeWidth={l.casing.width} fill="none" strokeLinecap="round" />}
                {/* A VM's vNIC is not a cable: dashed, with round dash ends so it still reads as one link. */}
                {l.tube ? <path d={l.tube.outline} fill={l.stops[0].color} fillOpacity={dark ? 0.16 : 0.12} stroke={l.stops[0].color} strokeOpacity={0.9} strokeWidth={1.6} /> :
                <path d={l.d} stroke={paintOf('lg', l)} strokeWidth={l.width} fill="none" strokeLinecap="round"
                  strokeDasharray={l.virtual ? `${l.width * 1.6} ${l.width * 2.2 + 3}` : undefined} />}
                {sel && !(l.tube && view.tubeLabels.length) && <path className="flow" d={l.d} stroke={l.tube ? l.stops[0].color : P.flow} strokeWidth={l.tube ? 3.5 : Math.max(1.5, l.width - 2)} strokeDasharray="1 11" fill="none" strokeLinecap="round" data-export="skip" />}
                <path d={l.d} stroke="transparent" strokeWidth={16} fill="none" style={{ pointerEvents: 'stroke', cursor: over(false) === 'inherit' ? 'inherit' : CUR.select }} data-export="skip"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (panning(e)) return startPan(e);
                    if (tool !== 'select' && tool !== 'trace') return;
                    // A cable of a fanned-out loom folds the loom back.
                    if (l.foldOf && tool === 'select') { st().toggleExpanded(l.foldOf, false); st().select({ type: 'bundle', id: l.foldOf }); return; }
                    st().select({ type: 'link', id: pickCable(view.links, toWorld(e.clientX, e.clientY), l.id) });
                  }} />
              </g>
            );
          })}
          {view.tubeLabels.map((t) => (
            <text key={'tl-' + t.id} transform={`translate(${t.x} ${t.y}) rotate(${t.angle})`} y={(t.size ?? 8.5) * 0.35} textAnchor="middle" fontSize={t.size ?? 8.5} fontWeight={t.ip ? 500 : 700} letterSpacing={t.ip ? 0 : '.04em'}
              fontFamily={t.ip ? MONO : undefined} fill={mix(t.color, P.text, t.ip ? 0.72 : 0.38)} opacity={t.dim ? 0.14 : 1} pointerEvents="none"
              stroke={mix(bgFill, t.color, 0.14)} strokeWidth={halo((t.size ?? 8.5) < 8 ? 0.8 : 4.5)} strokeLinejoin="round" paintOrder="stroke">
              {t.text}{t.sub && <><tspan dx="1.5">·</tspan><tspan dx="1.5" fontFamily={MONO} fontWeight={500} letterSpacing="0" fill={mix(t.color, P.text, 0.72)}>{t.sub}</tspan></>}
            </text>
          ))}
          {view.trunks.map((t) => {
            const sel = selBundle === t.id;
            return (
              <g key={t.id} data-loom={t.id} opacity={t.dim ? 0.14 : 1} style={perf ? undefined : { transition: 'opacity .2s' }}>
                {sel && <path d={t.d} stroke={P.accent} strokeWidth={t.width + 12} opacity={0.3} fill="none" strokeLinecap="round" data-export="skip" />}
                <path d={t.d} stroke={P.text} strokeOpacity={0.18} strokeWidth={t.width + 3} fill="none" strokeLinecap="round" />
                <path d={t.d} stroke={paintOf('tg', t)} strokeWidth={t.width} fill="none" strokeLinecap="round" />
                <path d={t.d} stroke={P.canvas} strokeOpacity={0.35} strokeWidth={1} strokeDasharray="2 5" fill="none" strokeLinecap="round" />
                <path d={t.d} stroke="transparent" strokeWidth={Math.max(18, t.width + 8)} fill="none" style={{ pointerEvents: 'stroke', cursor: over(false) === 'inherit' ? 'inherit' : CUR.select }} data-export="skip"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (panning(e)) return startPan(e);
                    if (tool !== 'select' && tool !== 'trace') return;
                    if (lens === 'physical' && tool === 'select') st().toggleExpanded(t.id, true);
                    st().select({ type: 'bundle', id: t.id });
                  }} />
              </g>
            );
          })}
          {view.arrows.map((a) => {
            const sel = selConn === a.id;
            // Lines sit a shade deeper than the fills of the same color.
            const c = a.color ? mix(a.color, P.text, 0.2) : P.muted;
            const w = a.label ? textWidth(a.label, 11, true) + 20 : 0;
            return (
              <g key={a.id} data-conn={a.id}>
                {sel && <path d={a.d} stroke={P.accent} strokeWidth={12} opacity={0.3} fill="none" strokeLinecap="round" data-export="skip" />}
                <path d={a.d} stroke={c} strokeWidth={2} fill="none" strokeLinecap="round" strokeDasharray={a.dash ? '2 7' : undefined} />
                {a.heads.map((h, i) => (
                  <path key={i} d="M-9-5.5 0 0-9 5.5" transform={`translate(${h.x} ${h.y}) rotate(${h.angle})`} fill="none" stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                ))}
                {a.label && (
                  <g pointerEvents="none">
                    <rect x={a.mid.x - w / 2} y={a.mid.y - 10} width={w} height={20} rx={10} fill={bgFill} />
                    <text x={a.mid.x} y={a.mid.y + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill={P.muted}>{a.label}</text>
                  </g>
                )}
                <path d={a.d} stroke="transparent" strokeWidth={14} fill="none" style={{ pointerEvents: 'stroke', cursor: over(false) === 'inherit' ? 'inherit' : CUR.select }} data-export="skip"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (panning(e)) return startPan(e);
                    if (tool === 'select' && e.button === 0) st().select({ type: 'connector', id: a.id });
                  }} />
              </g>
            );
          })}
          {/* Zone name strips sit above the cables, so a cable crossing into a zone slides under its name. */}
          {order.zones.filter((z) => !z.collapsed).map((z) => {
            const c = z.color || ZONE_COLORS[0];
            const head = Math.min(ZONE_HEAD, z.h);
            const lk = locked.has(z.id);
            return (
              <g key={'head-' + z.id} data-item={z.id}>
                <path d={`M${z.x} ${z.y + head}V${z.y + 18}a18 18 0 0 1 18 -18H${z.x + z.w - 18}a18 18 0 0 1 18 18V${z.y + head}Z`} fill={bgFill} pointerEvents="none" />
                <path d={`M${z.x} ${z.y + head}V${z.y + 18}a18 18 0 0 1 18 -18H${z.x + z.w - 18}a18 18 0 0 1 18 18V${z.y + head}Z`} fill={c} fillOpacity={(dark ? 0.16 : 0.12) + zoneTint} pointerEvents="none" />
                <path d={`M${z.x} ${z.y + head}V${z.y + 18}a18 18 0 0 1 18 -18H${z.x + z.w - 18}a18 18 0 0 1 18 18V${z.y + head}`} fill="none" stroke={c} strokeOpacity={dark ? 0.55 : 0.5} strokeWidth={1.25} pointerEvents="none" />
                <circle cx={z.x + 16} cy={z.y + head / 2} r={4} fill={c} pointerEvents="none" />
                {editing !== z.id && (
                  <text x={z.x + 28} y={z.y + head / 2 + 4.5} fontSize={12.5} fontWeight={650} fill={P.text} pointerEvents="none">{z.text || 'Zone'}</text>
                )}
                <rect x={z.x} y={z.y} width={z.w} height={head} fill="transparent" data-export="skip" style={{ cursor: over(lk) }}
                  onPointerDown={(e) => onItemDown(e, z)} />
                {z.locked && <text x={z.x + z.w - 40} y={z.y + head / 2 + 4} textAnchor="end" fontSize={11} fill={P.muted} data-export="skip" pointerEvents="none">Locked</text>}
                {zoneBtn(z, head)}
              </g>
            );
          })}
          {order.zones.filter((z) => z.collapsed).map((z) => {
            const c = z.color || ZONE_COLORS[0];
            const n = fv.counts.get(z.id) ?? 0;
            return (
              <g key={z.id} data-item={z.id}>
                <rect x={z.x} y={z.y} width={z.w} height={ZONE_HEAD} rx={ZONE_HEAD / 2} fill={bgFill} />
                <rect x={z.x} y={z.y} width={z.w} height={ZONE_HEAD} rx={ZONE_HEAD / 2} fill={c} fillOpacity={dark ? 0.22 : 0.14} stroke={c} strokeOpacity={dark ? 0.6 : 0.5} strokeWidth={1.25} />
                <circle cx={z.x + 16} cy={z.y + ZONE_HEAD / 2} r={4} fill={c} pointerEvents="none" />
                {editing !== z.id && (
                  <text x={z.x + 28} y={z.y + ZONE_HEAD / 2 + 4.5} fontSize={12.5} fontWeight={650} fill={P.text} pointerEvents="none">
                    {z.text || 'Zone'}<tspan fill={P.muted} fontWeight={500}>{`  ·  ${n} device${n === 1 ? '' : 's'}`}</tspan>
                  </text>
                )}
                <rect x={z.x} y={z.y} width={z.w} height={ZONE_HEAD} rx={ZONE_HEAD / 2} fill="transparent" data-export="skip" style={{ cursor: over(locked.has(z.id)) }}
                  onPointerDown={(e) => onItemDown(e, items.find((x) => x.id === z.id) ?? z)} />
                {zoneBtn(z, ZONE_HEAD, true)}
              </g>
            );
          })}
          {connectPick && cursor && d.devices.filter((x) => connectPick.includes(x.id)).map((x) => (
            <path key={'cp-' + x.id} d={route(x, cursor, 'curved').d} stroke={P.accent} strokeWidth={1.6} strokeDasharray="5 5" opacity={0.7} fill="none" data-export="skip" pointerEvents="none" />
          ))}
          {from && cursor && <path d={route(from, cursor, 'curved').d} stroke={P.accent} strokeWidth={2} strokeDasharray="5 5" fill="none" data-export="skip" pointerEvents="none" />}
          {show.devices.filter((dev) => !view.hidden.has(dev.id)).map((dev) => {
            const ic = ICONS[dev.kind];
            const sel = selIds.has(dev.id) || linkFrom === dev.id;
            return (
              <g key={dev.id} data-dev={dev.id} transform={`translate(${dev.x - 28} ${dev.y - 28})`} style={{ cursor: tool === 'link' && !space ? CUR.link : over(locked.has(dev.id)) }}
                onPointerDown={(e) => onNodeDown(e, dev.id)}>
                <g fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <path className={sel ? undefined : 'dev-halo'} d={HALO[ic.shape]} transform={`scale(${S})`} fill={sel ? P.selFill : 'transparent'} stroke={sel ? P.accent : 'none'} strokeWidth={2}
                    data-export={sel ? 'skip' : undefined} />
                  {/* A stacked switch: a second one peeks out behind, in both lenses. */}
                  {stackSize(dev) > 1 && <path d={BACKING.squircle} transform="translate(6 -6)" fill={bgFill} />}
                  {backingFor(dev.kind) && <path d={backingFor(dev.kind)!} fill={bgFill} stroke="none" />}
                  <g dangerouslySetInnerHTML={{ __html: ic.svg }} />
                </g>
                {stackSize(dev) > 1 && (
                  <g pointerEvents="none">
                    <rect x={37} y={43} width={28} height={17} rx={8.5} fill="currentColor" stroke={bgFill} strokeWidth={1.5} />
                    <text x={51} y={55} textAnchor="middle" fontSize={11} fontWeight={700} fill={bgFill}>×{stackSize(dev)}</text>
                  </g>
                )}
                {under.has(dev.id) && <path d={HALO[ic.shape]} transform={`scale(${S})`} fill="none" stroke={underColor} strokeWidth={1.8} strokeDasharray="5 4" strokeLinecap="round" data-export="skip" pointerEvents="none" />}
                {dev.locked && (
                  <g transform="translate(44 -6)" data-export="skip" pointerEvents="none">
                    <circle cx={8} cy={8} r={9} fill={P.tagBg} stroke={P.tagBorder} />
                    <g transform="translate(2 2) scale(.5)" fill="none" stroke={P.muted} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                      <rect x="5" y="11" width="14" height="9" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
                    </g>
                  </g>
                )}
              </g>
            );
          })}
          {view.stacks.map((sk) => {
            const ic = ICONS[sk.kind];
            const sel = selBundle === sk.id;
            const back = backingFor(sk.kind) ?? BACKING.squircle;
            return (
              <g key={sk.id} data-loom={sk.id} transform={`translate(${sk.x - 28} ${sk.y - 28})`} opacity={sk.dim ? 0.3 : 1} style={{ cursor: over(false) }}
                onPointerDown={(e) => onStackDown(e, sk.id, sk.members)}>
                <g fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <path d={HALO.squircle} transform={`translate(5 -5) scale(${S})`} fill={sel ? P.selFill : 'transparent'} stroke={sel ? P.accent : 'none'} strokeWidth={2} data-export={sel ? 'skip' : undefined} />
                  <path d={BACKING.squircle} transform="translate(10 -10)" fill={bgFill} opacity={0.5} />
                  <path d={BACKING.squircle} transform="translate(5 -5)" fill={bgFill} opacity={0.75} />
                  <path d={back} fill={bgFill} stroke="none" />
                  <g dangerouslySetInnerHTML={{ __html: ic.svg }} />
                </g>
                <g transform="translate(46 -16)" pointerEvents="none">
                  <rect x={-2} y={0} width={Math.max(22, String(sk.n).length * 8 + 14)} height={20} rx={10} fill={P.text} />
                  <text x={Math.max(22, String(sk.n).length * 8 + 14) / 2 - 2} y={14} textAnchor="middle" fontSize={11} fontWeight={700} fill={bgFill}>{sk.n}</text>
                </g>
              </g>
            );
          })}
          {view.stackLabels.map((lb) => {
            const sk = view.stacks.find((x) => x.id === lb.id)!;
            const tx = lb.align === 'start' ? lb.x : lb.align === 'end' ? lb.x + lb.w : lb.x + lb.w / 2;
            return (
              <g key={'sl-' + lb.id} data-loom={lb.id} pointerEvents="none" opacity={sk.dim ? 0.3 : 1}>
                <text x={tx} y={lb.y + 13} textAnchor={lb.align} fontSize={12} fontWeight={600} fill={P.text} stroke={bgFill} strokeWidth={halo(4)} strokeLinejoin="round" paintOrder="stroke">{sk.title}</text>
                <text x={tx} y={lb.y + 28} textAnchor={lb.align} fontSize={11} fill={P.muted}>{sk.sub}</text>
              </g>
            );
          })}
          {view.tags.map((t, i) => (
            <g key={i} data-tag={t.link ?? ''} pointerEvents="none">
              <rect x={t.x} y={t.y} width={t.w} height={20} rx={10} fill={P.tagBg} stroke={P.tagBorder} />
              <text x={t.x + t.w / 2} y={t.y + 13.5} textAnchor="middle" fontSize={10} fontFamily={MONO} fill={P.text}>{t.text}</text>
            </g>
          ))}
          {drag?.kind === 'label' && (() => {
            const dev = show.devices.find((x) => x.id === drag.id)!;
            return <line x1={dev.x} y1={dev.y} x2={dev.x + drag.dx + drag.w / 2} y2={dev.y + drag.dy + drag.h / 2} stroke={P.accent} strokeWidth={1.5} strokeDasharray="3 4" data-export="skip" />;
          })()}
          {view.labels.map((lb) => {
            const tx = lb.align === 'start' ? lb.x : lb.align === 'end' ? lb.x + lb.w : lb.x + lb.w / 2;
            return (
              <g key={lb.id} data-dev={lb.id} onPointerDown={(e) => onLabelDown(e, lb.id)} style={{ cursor: over(false) }}>
                <rect x={lb.x} y={lb.y} width={lb.w} height={lb.h} fill="transparent" />
                <text x={tx} y={lb.y + 13} textAnchor={lb.align} fontSize={12} fontWeight={600} fill={P.text}>{lb.name}</text>
                <text x={tx} y={lb.y + 28} textAnchor={lb.align} fontSize={11} fontFamily={MONO} fill={lb.warn ? '#DC2626' : P.muted} stroke={bgFill} strokeWidth={halo(4)} strokeLinejoin="round" paintOrder="stroke">{lb.ipText}</text>
              </g>
            );
          })}
          {selLink && tool !== 'trace' && view.links.filter((l) => l.id === selLink).map((l) => l.handles.map((h, i) => (
            <circle key={i} cx={h.x} cy={h.y} r={4} fill={bgFill} stroke={P.accent} strokeWidth={2} data-export="skip" pointerEvents="none" />
          )))}
          {order.notes.map((n) => {
            const fs = NOTE_FONT[n.size ?? 'm'], lh = lineHeight(fs);
            const b = box(n);
            const lines = wrapText(n.text ?? '', n.w - NOTE_PAD * 2, fs, n.bold);
            const empty = !n.text?.trim();
            const bgc = n.bgColor || P.muted;
            const color = n.color || (n.bg === 'solid' ? contrastOn(bgc) : P.text);
            const anchor = n.align === 'center' ? 'middle' : n.align === 'right' ? 'end' : 'start';
            const tx = n.align === 'center' ? b.x + b.w / 2 : n.align === 'right' ? b.x + b.w - NOTE_PAD : b.x + NOTE_PAD;
            return (
              <g key={n.id} data-item={n.id} style={{ cursor: over(locked.has(n.id)) }} onPointerDown={(e) => onItemDown(e, n)}>
                {n.bg && <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={8} fill={bgc} fillOpacity={n.bg === 'solid' ? 0.92 : dark ? 0.2 : 0.14} pointerEvents="none" />}
                <rect className={selIts.has(n.id) ? undefined : 'note-hit'} x={b.x} y={b.y} width={b.w} height={b.h} rx={8} fill="transparent" stroke="none" strokeDasharray="4 4"
                  vectorEffect="non-scaling-stroke" data-export="skip" />
                {editing !== n.id && (empty
                  ? <text x={tx} y={b.y + NOTE_PAD + fs * 0.95} textAnchor={anchor} fontSize={fs} fill={P.muted} fontStyle="italic" data-export="skip" pointerEvents="none">Empty note</text>
                  : lines.map((ln, i) => (
                    <text key={i} x={tx} y={b.y + NOTE_PAD + fs * 0.95 + i * lh} textAnchor={anchor} fontSize={fs} fontWeight={n.bold ? 700 : 400} fill={color}
                      stroke={n.bg ? 'none' : bgFill} strokeWidth={halo(4)} strokeLinejoin="round" paintOrder="stroke" pointerEvents="none" style={{ whiteSpace: 'pre' }}>{ln}</text>
                  )))}
              </g>
            );
          })}
          {shownItems.map(itemChrome)}
          {draft && (() => {
            const x = Math.min(draft.x0, draft.x1), y = Math.min(draft.y0, draft.y1), w = Math.abs(draft.x1 - draft.x0), h = Math.abs(draft.y1 - draft.y0);
            const sq = draft.type === 'shape' && (shapeKind === 'square' || shapeKind === 'circle');
            const ww = sq ? Math.max(w, h) : w, hh = sq ? Math.max(w, h) : h;
            const xx = draft.x1 < draft.x0 ? draft.x0 - ww : x, yy = draft.y1 < draft.y0 ? draft.y0 - hh : y;
            const props = { fill: P.selFill, stroke: P.accent, strokeWidth: 1.5, strokeDasharray: '5 4', vectorEffect: 'non-scaling-stroke' as const, pointerEvents: 'none' as const, 'data-export': 'skip' };
            return draft.type === 'shape' && shapeKind === 'circle' ? <ellipse cx={xx + ww / 2} cy={yy + hh / 2} rx={ww / 2} ry={hh / 2} {...props} />
              : draft.type === 'shape' && shapeKind === 'triangle' ? <path d={`M${xx + ww / 2} ${yy}L${xx + ww} ${yy + hh}H${xx}Z`} {...props} />
              : <rect x={xx} y={yy} width={ww} height={hh} rx={draft.type === 'zone' ? 18 : 10} {...props} />;
          })()}
          {groupBoxes.map((b) => (
            <rect key={b.id} data-export="skip" x={b.x} y={b.y} width={b.w} height={b.h} rx={16} fill="none" stroke={P.accent} strokeOpacity={0.55}
              strokeWidth={1.2} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" pointerEvents="none" />
          ))}
          {marquee && (
            <rect data-export="skip" x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.y0, marquee.y1)} width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.y1 - marquee.y0)}
              fill={P.selFill} stroke={P.accent} strokeWidth={1.2} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" pointerEvents="none" rx={4} />
          )}
        </g>
      </svg>
      {menu && <CanvasMenu at={menu} onClose={() => setMenu(null)} onSay={toast} />}
      {editing && <ItemEditor key={editing} id={editing} vp={v0} shown={shownItems.find((x) => x.id === editing)} />}
      {!d.devices.length && !items.length && (
        <div className="empty">
          <strong>Start your diagram</strong>
          <span>Open the device library ({KEYS.device}) and drag a router or switch onto the canvas. Then pick the link tool ({KEYS.link}) and click two devices.</span>
        </div>
      )}
    </div>
  );
}

/** On-canvas text editing for a zone label, a shape caption or a note. Done on Esc, click away, or Enter (Ctrl+Enter in a note). */
function ItemEditor({ id, vp, shown }: { id: string; vp: Viewport; shown?: Item }) {
  const stored = useStore((s) => s.diagram.items?.find((x) => x.id === id));
  // Where it is drawn (a collapsed zone or one slid up under a collapsed sibling), with the text being typed.
  const it = stored && shown ? { ...stored, y: shown.y, h: shown.type === 'note' ? stored.h : shown.h } : stored;
  const theme = useStore((s) => s.theme);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = ref.current; if (el) { el.focus(); el.select(); } }, []);
  if (!it) return null;
  const P = PALETTES[theme];
  const b = box(it), z = vp.zoom;
  const done = () => useStore.getState().setEditing(null);
  const set = (text: string) => useStore.getState().updateItem(id, { text }, false);
  const fs = it.type === 'note' ? NOTE_FONT[it.size ?? 'm'] : it.type === 'zone' ? 12.5 : 13;
  const style: React.CSSProperties = it.type === 'zone'
    ? { left: vp.x + (b.x + 22) * z, top: vp.y + (b.y + 3) * z, width: Math.max(120, (b.w - 40) * z), height: (Math.min(ZONE_HEAD, b.h) - 6) * z, fontWeight: 650, padding: `0 ${6 * z}px` }
    : it.type === 'note'
      ? { left: vp.x + b.x * z, top: vp.y + b.y * z, width: b.w * z, height: b.h * z, padding: NOTE_PAD * z, fontWeight: it.bold ? 700 : 400, lineHeight: `${lineHeight(fs) * z}px`, textAlign: it.align ?? 'left',
        color: it.color || (it.bg === 'solid' ? contrastOn(it.bgColor || P.muted) : P.text),
        ...(it.bg ? { background: it.bg === 'solid' ? it.bgColor || P.muted : `color-mix(in srgb, ${it.bgColor || P.muted} ${theme === 'dark' ? 20 : 14}%, transparent)` } : {}) }
      : { left: vp.x + (b.x + 8) * z, top: vp.y + (b.y + b.h / 2 - 16) * z, width: (b.w - 16) * z, height: 32 * z, fontWeight: 650, textAlign: 'center', padding: 4 * z };
  return (
    <textarea ref={ref} className={'item-editor ie-' + it.type} value={it.text ?? ''} spellCheck={it.type === 'note'}
      placeholder={it.type === 'zone' ? 'Zone name' : it.type === 'note' ? 'Type a note' : 'Caption'}
      aria-label={it.type === 'zone' ? 'Zone name' : it.type === 'note' ? 'Note text' : 'Shape caption'}
      style={{ ...style, fontSize: fs * z }}
      onChange={(e) => set(it.type === 'zone' ? e.target.value.replace(/\n/g, ' ') : e.target.value)}
      onBlur={done}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (it.type !== 'note' || e.ctrlKey || e.metaKey))) { e.preventDefault(); done(); }
      }} />
  );
}

/** Paper mode: the sheet laid over the drawing, with its print area dashed and a caption above. */
function PaperSheet({ paper, zoom, dark, muted, accent }: { paper: Paper; zoom: number; dark: boolean; muted: string; accent: string }) {
  const s = sheetRect(paper), a = printArea(paper);
  const pct = Math.round(paper.scale * 100), small = paper.scale < READABLE;
  const fs = 12 / zoom;
  return (
    <g data-export="skip" data-paper pointerEvents="none">
      <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={4 / zoom} fill="#000" opacity={dark ? 0.35 : 0.07} transform={`translate(${2 / zoom} ${5 / zoom})`} />
      <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={4 / zoom} fill={dark ? '#FFFFFF' : '#FFFFFF'} fillOpacity={dark ? 0.035 : 0.78}
        stroke={dark ? 'rgba(148,163,184,.35)' : 'rgba(28,28,31,.14)'} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <rect x={a.x} y={a.y} width={a.w} height={a.h} fill="none" stroke={muted} strokeOpacity={0.55} strokeWidth={1} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
      <text x={s.x} y={s.y - 8 / zoom} fontSize={fs} fill={small ? accent : muted} fontWeight={500}>
        {PAPERS[paper.size].label} · {paper.orient === 'portrait' ? 'Portrait' : 'Landscape'} · {dims(paper.size, paper.orient)} · {pct}%{small ? ' · small print' : ''}
      </text>
    </g>
  );
}
