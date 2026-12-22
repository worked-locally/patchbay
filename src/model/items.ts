import type { Diagram, Item, NoteSize, ShapeKind } from './types';

/** Zone tints: soft enough to sit behind devices in both themes. */
export const ZONE_COLORS = ['#7FA6DB', '#5FB0B4', '#9CC57E', '#DDB070', '#DC94A0', '#BC98D4', '#94A0B0'];
/** Shape outlines and note text. The first entry stands for the theme's text color. */
export const INK_COLORS = ['', '#7FA6DB', '#5FB0B4', '#9CC57E', '#DDB070', '#DC94A0', '#BC98D4'];

export const NOTE_FONT: Record<NoteSize, number> = { s: 12, m: 15, l: 20 };
export const NOTE_PAD = 8;
/** Note background swatches. */
export const NOTE_BG = ['#DDB070', '#9CC57E', '#7FA6DB', '#BC98D4', '#DC94A0', '#5FB0B4'];

/** Black or white text, whichever reads better on a color. */
export function contrastOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#1C1C1F';
  const n = parseInt(m[1], 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16 & 255) + 0.7152 * lin(n >> 8 & 255) + 0.0722 * lin(n & 255);
  return L > 0.42 ? '#1C1C1F' : '#FFFFFF';
}
export const ZONE_HEAD = 30;
export const MIN_W = 40, MIN_H = 30;

export const SHAPE_LABELS: Record<ShapeKind, string> = { rect: 'Rectangle', square: 'Square', circle: 'Circle', triangle: 'Triangle' };

/** New items get these sizes when placed with a click instead of a drag. */
export function defaultSize(type: Item['type'], shape?: ShapeKind): { w: number; h: number } {
  if (type === 'zone') return { w: 440, h: 286 };
  if (type === 'note') return { w: 220, h: 40 };
  return shape === 'rect' ? { w: 176, h: 110 } : { w: 132, h: 132 };
}

/** Square and circle keep equal sides. */
export const keepsAspect = (it: Item) => it.type === 'shape' && (it.shape === 'square' || it.shape === 'circle');

let measure: CanvasRenderingContext2D | null | undefined;
/** Text width: the browser's own measure when there is one, an estimate otherwise (tests). */
export function textWidth(text: string, size: number, bold = false): number {
  if (measure === undefined) {
    try { measure = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null; } catch { measure = null; }
  }
  if (measure) {
    measure.font = `${bold ? 700 : 400} ${size}px Inter, system-ui, -apple-system, Segoe UI, sans-serif`;
    return measure.measureText(text).width;
  }
  return text.length * size * (bold ? 0.6 : 0.55);
}

/** Word-wrap a note's text to its width. Blank lines are kept. */
export function wrapText(text: string, width: number, size: number, bold = false): string[] {
  const out: string[] = [];
  for (const para of (text || '').split('\n')) {
    const words = para.split(/(\s+)/).filter((w) => w.length);
    let line = '';
    for (const w of words) {
      const next = line + w;
      if (line && /\S/.test(w) && textWidth(next.trimEnd(), size, bold) > width) { out.push(line.trimEnd()); line = w; }
      else line = next;
    }
    out.push(line.trimEnd());
  }
  return out;
}

export const lineHeight = (size: number) => Math.round(size * 1.4);

/** A note grows to fit its text: its height always follows from text, width and size. */
export function noteHeight(it: Item): number {
  const fs = NOTE_FONT[it.size ?? 'm'];
  const lines = wrapText(it.text ?? '', it.w - NOTE_PAD * 2, fs, it.bold);
  return Math.max(fs + NOTE_PAD * 2, lines.length * lineHeight(fs) + NOTE_PAD * 2);
}

/** The box as drawn (notes take their height from the text). */
export function box(it: Item) {
  return { x: it.x, y: it.y, w: it.w, h: it.type === 'note' ? noteHeight(it) : it.h };
}

const inside = (p: { x: number; y: number }, z: { x: number; y: number; w: number; h: number }) =>
  p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h;
const contains = (o: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  b.x >= o.x && b.y >= o.y && b.x + b.w <= o.x + o.w && b.y + b.h <= o.y + o.h;

/**
 * What moves along with a zone: devices whose center sits in it, and zones, shapes and notes
 * that fit entirely inside it (so nested zones carry their own contents too).
 */
export function zoneContents(d: Diagram, zoneId: string): { devices: string[]; items: string[] } {
  const items = d.items ?? [];
  const z = items.find((x) => x.id === zoneId);
  if (!z || z.type !== 'zone') return { devices: [], items: [] };
  const zb = box(z);
  return {
    devices: d.devices.filter((x) => inside(x, zb)).map((x) => x.id),
    items: items.filter((x) => x.id !== z.id && contains(zb, box(x))).map((x) => x.id),
  };
}

/** The innermost zone around a point, if any. */
export function zoneAt(d: Diagram, p: { x: number; y: number }): Item | undefined {
  let best: Item | undefined;
  for (const z of d.items ?? []) {
    if (z.type !== 'zone' || !inside(p, z)) continue;
    if (!best || z.w * z.h < best.w * best.h) best = z;
  }
  return best;
}

/**
 * A device's location from the zones around it, outermost first: "HQ / Building 2 / IDF-3".
 * Unnamed zones are skipped.
 */
export function zonePath(d: Diagram, p: { x: number; y: number }): string {
  return (d.items ?? [])
    .filter((z) => z.type === 'zone' && z.text?.trim() && inside(p, z))
    .sort((a, b) => b.w * b.h - a.w * a.h)
    .map((z) => z.text!.trim())
    .join(' / ');
}

/** Drawing order: zones by size (big ones behind, so nested zones show), then shapes, then notes, each in list order. */
export function drawOrder(items: Item[]): { zones: Item[]; shapes: Item[]; notes: Item[] } {
  return {
    zones: items.filter((x) => x.type === 'zone').sort((a, b) => b.w * b.h - a.w * a.h),
    shapes: items.filter((x) => x.type === 'shape'),
    notes: items.filter((x) => x.type === 'note'),
  };
}

/** Bounds of every device and item, for fitting the view. */
export function contentBounds(d: Diagram): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const xs: number[] = [], ys: number[] = [];
  for (const x of d.devices) { xs.push(x.x - 140, x.x + 180); ys.push(x.y - 120, x.y + 120); }
  for (const it of d.items ?? []) { const b = box(it); xs.push(b.x - 40, b.x + b.w + 40); ys.push(b.y - 40, b.y + b.h + 40); }
  if (!xs.length) return null;
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/** The zone directly around a zone (the smallest other zone that holds it), if any. */
export function parentZone(items: Item[], z: Item): Item | undefined {
  let best: Item | undefined;
  for (const o of items) {
    if (o.id === z.id || o.type !== 'zone' || !contains(o, z) || (o.w === z.w && o.h === z.h)) continue;
    if (!best || o.w * o.h < best.w * best.h) best = o;
  }
  return best;
}

/** Zones whose parent is this zone. */
export const childZones = (items: Item[], z: Item) => items.filter((o) => o.type === 'zone' && o.id !== z.id && parentZone(items, o)?.id === z.id);

/**
 * The collapse button on a zone. A zone with sub-zones folds or unfolds all of them (it stays open itself);
 * a zone without sub-zones folds itself. Returns the zone ids to change and the new state.
 */
export function collapseTargets(items: Item[], z: Item): { ids: string[]; collapsed: boolean } {
  const kids = childZones(items, z);
  if (!kids.length) return { ids: [z.id], collapsed: !z.collapsed };
  return { ids: kids.map((k) => k.id), collapsed: kids.some((k) => !k.collapsed) };
}

export interface FoldView {
  /** The page as drawn: collapsed zones are name strips, things under them slide up, folded contents are gone. */
  diagram: Diagram;
  /** Devices folded inside a collapsed zone, and where their cables now end (the zone's strip). */
  folds: Map<string, { x: number; y: number; zone: string }>;
  /** Devices counted in each collapsed zone. */
  counts: Map<string, number>;
}

/**
 * Display-only folding for collapsed zones. Nothing stored moves: a collapsed zone shows as its name strip,
 * and inside its parent zone everything below it (in the same columns) slides up to close the gap, like an
 * accordion; the parent shrinks to fit. Devices inside a collapsed zone are hidden and their outside cables
 * end at the strip.
 */
export function foldView(d: Diagram): FoldView {
  const items = d.items ?? [];
  const folds = new Map<string, { x: number; y: number; zone: string }>();
  const counts = new Map<string, number>();
  if (!items.some((z) => z.type === 'zone' && z.collapsed)) return { diagram: d, folds, counts };
  const zones = items.filter((z) => z.type === 'zone');
  const parent = new Map(zones.map((z) => [z.id, parentZone(items, z)]));
  const inZone = (z: Item, p: { x: number; y: number }) => inside(p, z);
  // A collapsed zone inside another collapsed zone is simply hidden.
  const hiddenZone = (z: Item) => { for (let p = parent.get(z.id); p; p = parent.get(p.id)) if (p.collapsed) return true; return false; };
  const dy = new Map<string, number>();
  const add = (id: string, v: number) => dy.set(id, (dy.get(id) ?? 0) + v);
  const shrink = new Map<string, number>();
  // Inner zones first, so a parent knows how much its children gave back.
  for (const z of [...zones].sort((a, b) => a.w * a.h - b.w * b.h)) {
    if (hiddenZone(z)) continue;
    let r = 0;
    if (z.collapsed) r = z.h - ZONE_HEAD;
    else {
      // Shrink to fit what is left inside, if a child gave room back.
      const kids = zones.filter((k) => parent.get(k.id)?.id === z.id);
      if (kids.some((k) => (shrink.get(k.id) ?? 0) > 0)) {
        const bottoms: number[] = [z.y + ZONE_HEAD + 24];
        for (const k of kids) bottoms.push(k.y + (dy.get(k.id) ?? 0) + k.h - (shrink.get(k.id) ?? 0) + 22);
        for (const x of d.devices) if (inZone(z, x) && !kids.some((k) => inZone(k, x))) bottoms.push(x.y + (dy.get(x.id) ?? 0) + 66);
        for (const it of items) if (it.type !== 'zone' && contains(z, box(it)) && !kids.some((k) => contains(k, box(it)))) { const b = box(it); bottoms.push(b.y + (dy.get(it.id) ?? 0) + b.h + 22); }
        r = Math.max(0, z.y + z.h - Math.max(...bottoms));
      }
    }
    if (!r) continue;
    shrink.set(z.id, r);
    // Inside the parent (or the whole page for a top-level zone with no parent: nothing slides), everything
    // below this zone that shares its columns slides up.
    const p = parent.get(z.id);
    if (!p) continue;
    const below = (y: number, x0: number, x1: number) => y >= z.y + z.h - 1 && x1 > z.x && x0 < z.x + z.w;
    for (const x of d.devices) if (inZone(p, x) && below(x.y - 28, x.x - 28, x.x + 28)) add(x.id, -r);
    for (const it of items) if (it.id !== z.id && contains(p, box(it)) && below(it.y, it.x, it.x + it.w)) add(it.id, -r);
  }
  const counted = (z: Item) => d.devices.filter((x) => inZone(z, x));
  for (const z of zones) {
    if (!z.collapsed || hiddenZone(z)) continue;
    const at = { x: z.x + z.w / 2, y: z.y + (dy.get(z.id) ?? 0) + ZONE_HEAD / 2, zone: z.id };
    const ds = counted(z);
    counts.set(z.id, ds.length);
    for (const x of ds) folds.set(x.id, at);
  }
  const gone = (it: Item) => zones.some((z) => z.collapsed && !hiddenZone(z) && z.id !== it.id && contains(z, box(it)));
  const view: Diagram = {
    ...d,
    devices: d.devices.map((x) => (dy.has(x.id) ? { ...x, y: x.y + dy.get(x.id)! } : x)),
    items: items.filter((it) => !gone(it)).map((it) => {
      const y = it.y + (dy.get(it.id) ?? 0);
      const h = it.type === 'zone' ? (it.collapsed ? ZONE_HEAD : it.h - (shrink.get(it.id) ?? 0)) : it.h;
      return y === it.y && h === it.h ? it : { ...it, y, h };
    }),
  };
  return { diagram: view, folds, counts };
}

type Rect = { x: number; y: number; w: number; h: number };

/**
 * After Tidy moves devices, each zone follows its own devices: it is re-fitted around them (inner zones first,
 * so a building zone wraps its closets), and the shapes and notes inside move with it. Locked zones stay.
 * `moved` holds new device centers. Returns new boxes for the zones, shapes and notes that change.
 */
export function refitZones(d: Diagram, moved: Record<string, { x: number; y: number }>, snapTo = 11): Record<string, Rect> {
  const items = d.items ?? [];
  const out: Record<string, Rect> = {};
  const snap = (v: number) => Math.round(v / snapTo) * snapTo;
  const zones = items.filter((z) => z.type === 'zone' && !z.locked).sort((a, b) => a.w * a.h - b.w * b.h);
  const members = new Map(zones.map((z) => [z.id, zoneContents(d, z.id)]));
  for (const z of zones) {
    const m = members.get(z.id)!;
    const kids = m.items.map((id) => items.find((x) => x.id === id)!).filter((x) => x.type === 'zone');
    const changed = m.devices.some((id) => moved[id]) || kids.some((k) => out[k.id]);
    if (!changed || (!m.devices.length && !kids.length)) continue;
    const xs: number[] = [], ys: number[] = [], xe: number[] = [], ye: number[] = [];
    for (const id of m.devices) {
      const dev = d.devices.find((x) => x.id === id)!;
      const p = moved[id] ?? dev;
      xs.push(p.x - 66); xe.push(p.x + 132); ys.push(p.y - 88); ye.push(p.y + 66);
    }
    for (const k of kids) {
      const r = out[k.id] ?? k;
      xs.push(r.x - 22); xe.push(r.x + r.w + 22); ys.push(r.y - ZONE_HEAD - 12); ye.push(r.y + r.h + 22);
    }
    const r = { x: snap(Math.min(...xs)), y: snap(Math.min(...ys)) };
    out[z.id] = { ...r, w: snap(Math.max(...xe) - r.x), h: snap(Math.max(...ye) - r.y) };
  }
  return carryItems(d, out);
}

/** Shapes and notes ride along with the innermost zone they were in. Adds their new boxes to `out` (zone boxes). */
export function carryItems(d: Diagram, out: Record<string, Rect>): Record<string, Rect> {
  const items = d.items ?? [];
  const zones = items.filter((z) => z.type === 'zone' && !z.locked).sort((a, b) => a.w * a.h - b.w * b.h);
  for (const it of items) {
    if (it.type === 'zone' || it.locked) continue;
    const z = zones.filter((x) => out[x.id] && contains(x, box(it))).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (!z) continue;
    const n = out[z.id];
    out[it.id] = { x: it.x + (n.x - z.x), y: it.y + (n.y - z.y), w: it.w, h: it.h };
  }
  return out;
}

/**
 * After Tidy: nudge devices so nothing sits on a zone it doesn't belong to (its name strip included)
 * and zones that aren't nested don't overlap. Each fix shifts a whole band of the drawing (everything
 * below a line, or right of one), so rows and columns stay straight. Only devices in `movable` move.
 * Returns `target` with the extra moves folded in.
 */
export function clearZones(d: Diagram, target: Record<string, { x: number; y: number }>, movable: Set<string>, snapTo = 11) {
  const zones = (d.items ?? []).filter((z) => z.type === 'zone');
  if (!zones.length) return target;
  const pos = { ...target };
  const at = (id: string) => pos[id] ?? d.devices.find((x) => x.id === id)!;
  const mem = new Map(zones.map((z) => [z.id, new Set(zoneContents(d, z.id).devices)]));
  const nested = new Map(zones.map((z) => [z.id, new Set(zoneContents(d, z.id).items)]));
  const GAP = 11, HEAD_GAP = 44;
  const hit = (p: Rect, q: Rect) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
  const grow = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });
  const shift = (pick: (p: { x: number; y: number }) => boolean, dx: number, dy: number) => {
    dx = Math.ceil(dx / snapTo) * snapTo; dy = Math.ceil(dy / snapTo) * snapTo;
    let n = 0;
    for (const dev of d.devices) {
      const p = at(dev.id);
      if (movable.has(dev.id) && pick(p)) { pos[dev.id] = { x: p.x + dx, y: p.y + dy }; n++; }
    }
    return n > 0;
  };
  const range = (ids: Set<string>, k: 'x' | 'y') => { const v = [...ids].map((i) => at(i)[k]); return [Math.min(...v), Math.max(...v)]; };
  const skip = new Set<string>();
  for (let round = 0; round < 80; round++) {
    const boxes = refitZones(d, pos, snapTo);
    const zb = (z: Item): Rect => boxes[z.id] ?? box(z);
    let fixed = false;
    // A device on a zone it isn't in.
    outer: for (const z of zones) {
      const m = mem.get(z.id)!;
      if (!m.size) continue;
      const b = zb(z);
      for (const dev of [...d.devices].sort((p, q) => at(p.id).y - at(q.id).y)) {
        const key = z.id + dev.id;
        if (m.has(dev.id) || skip.has(key)) continue;
        const r = devRect(at(dev.id));
        if (!hit(grow(r, GAP), b)) continue;
        const [y0, y1] = range(m, 'y'), [x0, x1] = range(m, 'x'), p = at(dev.id);
        const zoneMoves = [...m].every((i) => movable.has(i)), devMoves = movable.has(dev.id);
        const ok =
          p.y < y0 ? zoneMoves && shift((q) => q.y >= y0, 0, r.y + r.h + HEAD_GAP - b.y) :    // above: the zone moves down, with room for the cables
          p.y > y1 ? devMoves && shift((q) => q.y >= p.y, 0, b.y + b.h + GAP - r.y) :        // below: it moves down
          p.x > x1 ? devMoves && shift((q) => q.x >= p.x, b.x + b.w + GAP - r.x, 0) :        // right: it moves right
          p.x < x0 ? zoneMoves && shift((q) => q.x >= x0, r.x + r.w + GAP - b.x, 0) : false;  // left: the zone moves right
        if (!ok) { skip.add(key); continue; }
        fixed = true; break outer;
      }
    }
    if (fixed) continue;
    // Two zones side by side (neither inside the other) that overlap.
    outer2: for (const z1 of zones) for (const z2 of zones) {
      if (z1 === z2 || nested.get(z1.id)!.has(z2.id) || nested.get(z2.id)!.has(z1.id) || skip.has(z1.id + z2.id)) continue;
      const m1 = mem.get(z1.id)!, m2 = mem.get(z2.id)!;
      if (!m1.size || !m2.size) continue;
      const b1 = zb(z1), b2 = zb(z2);
      if (!hit(grow(b1, GAP / 2), grow(b2, GAP / 2)) || b1.x > b2.x || (b1.x === b2.x && b1.y > b2.y)) continue;
      const [ax1] = range(m1, 'x').slice(1), [bx0] = range(m2, 'x'), [ay0, ay1] = range(m1, 'y'), [by0, by1] = range(m2, 'y');
      const all = (m: Set<string>) => [...m].every((i) => movable.has(i));
      const ok =
        ax1 < bx0 ? all(m2) && shift((q) => q.x >= bx0, b1.x + b1.w + GAP - b2.x, 0) :
        ay1 < by0 ? all(m2) && shift((q) => q.y >= by0, 0, b1.y + b1.h + GAP - b2.y) :
        by1 < ay0 ? all(m1) && shift((q) => q.y >= ay0, 0, b2.y + b2.h + GAP - b1.y) : false;
      if (!ok) { skip.add(z1.id + z2.id); continue; }
      fixed = true; break outer2;
    }
    if (!fixed) break;
  }
  return pos;
}

/** Each device's innermost zone, for keeping a zone's devices together in Tidy. */
export function zoneMap(d: Diagram): Map<string, string> {
  const m = new Map<string, string>();
  for (const x of d.devices) { const z = zoneAt(d, x); if (z) m.set(x.id, z.id); }
  return m;
}

/** Inner padding of a zone: how close its contents may come to its edges and below its name strip. */
export const ZONE_PAD = 11;
/** The space a device takes for nesting rules: its icon plus the name under it. */
export const devRect = (p: { x: number; y: number }): Rect => ({ x: p.x - 28, y: p.y - 28, w: 56, h: 56 + 34 });

/**
 * Locked things, including everything inside a locked zone (a locked zone pins its contents too).
 * Collapse and expand still work on them; nothing else does.
 */
export function lockedSet(d: Diagram): Set<string> {
  const out = new Set<string>();
  for (const x of d.devices) if (x.locked) out.add(x.id);
  for (const it of d.items ?? []) {
    if (!it.locked) continue;
    out.add(it.id);
    if (it.type === 'zone') { const c = zoneContents(d, it.id); c.devices.forEach((i) => out.add(i)); c.items.forEach((i) => out.add(i)); }
  }
  return out;
}

/** Is this inside a locked zone (as opposed to being locked itself)? */
export function inLockedZone(d: Diagram, id: string): boolean {
  for (const z of d.items ?? []) {
    if (z.type !== 'zone' || !z.locked || z.id === id) continue;
    const c = zoneContents(d, z.id);
    if (c.devices.includes(id) || c.items.includes(id)) return true;
  }
  return false;
}

/** A selection plus everything inside its zones (a copied zone brings its contents). */
export function withContents(d: Diagram, ids: string[], its: string[]): { ids: string[]; its: string[] } {
  const dev = new Set(ids), it = new Set(its);
  for (const z of d.items ?? []) if (it.has(z.id) && z.type === 'zone') {
    const c = zoneContents(d, z.id);
    c.devices.forEach((x) => dev.add(x));
    c.items.forEach((x) => it.add(x));
  }
  return { ids: [...dev], its: [...it] };
}

/** How far a zone's edges may be dragged in without cutting into what it holds. */
export function innerBounds(d: Diagram, zoneId: string): { x0: number; y0: number; x1: number; y1: number } | null {
  const c = zoneContents(d, zoneId);
  const rs: Rect[] = [
    ...d.devices.filter((x) => c.devices.includes(x.id)).map(devRect),
    ...(d.items ?? []).filter((x) => c.items.includes(x.id)).map(box),
  ];
  if (!rs.length) return null;
  return {
    x0: Math.min(...rs.map((r) => r.x)) - ZONE_PAD, y0: Math.min(...rs.map((r) => r.y)) - ZONE_HEAD - ZONE_PAD,
    x1: Math.max(...rs.map((r) => r.x + r.w)) + ZONE_PAD, y1: Math.max(...rs.map((r) => r.y + r.h)) + ZONE_PAD,
  };
}

/**
 * Nesting rules, applied when something is dropped, drawn, pasted or resized. Whatever lands in a zone sits
 * fully below its name strip (it is pushed down), and a zone grows to hold anything that pokes past its left,
 * right or bottom edge; growth passes up to the zones around it. Zones never shrink here. A locked zone does
 * not grow: what was dropped in it is nudged back inside instead.
 * `devIds`/`itemIds` are what moved (contents carried along included). In 'resize' mode the one item was
 * resized, so a top edge pulled into the parent's strip is trimmed instead of pushing the whole box down.
 * Returns the new positions and boxes to apply.
 */
export function settle(d: Diagram, devIds: string[], itemIds: string[], mode: 'move' | 'resize' = 'move', unit = 11): { devices: Record<string, { x: number; y: number }>; items: Record<string, Rect> } {
  const items = d.items ?? [];
  const locked = lockedSet(d);
  const rect = new Map<string, Rect>(items.map((i) => [i.id, { ...box(i) }]));
  const pos = new Map(d.devices.map((x) => [x.id, { x: x.x, y: x.y }]));
  const outD: Record<string, { x: number; y: number }> = {}, outI: Record<string, Rect> = {};
  const moving = new Set([...devIds, ...itemIds]);
  const zones = items.filter((z) => z.type === 'zone');
  const area = (r: Rect) => r.w * r.h;
  const up = (v: number) => Math.ceil(v / unit - 1e-6) * unit, down = (v: number) => Math.floor(v / unit + 1e-6) * unit;
  const rOf = (id: string) => (pos.has(id) ? devRect(pos.get(id)!) : rect.get(id)!);
  const isZone = (id: string) => zones.some((z) => z.id === id);
  const within = (id: string, zr: Rect) => (pos.has(id) ? inside(pos.get(id)!, zr) : contains(zr, rect.get(id)!));
  const movingZones = zones.filter((z) => moving.has(z.id));
  const roots = [...moving].filter((id) => !movingZones.some((z) => z.id !== id && within(id, rect.get(z.id)!) && (pos.has(id) || area(rect.get(z.id)!) > area(rect.get(id)!))));
  const shift = (id: string, dx: number, dy: number) => {
    if (!dx && !dy) return;
    // A zone carries what moved with it (never things it was merely dropped over).
    const own = isZone(id) ? [...moving].filter((t) => t !== id && within(t, rect.get(id)!)) : [];
    for (const t of [id, ...own]) {
      if (pos.has(t)) { const p = pos.get(t)!; p.x += dx; p.y += dy; outD[t] = p; }
      else { const r = rect.get(t)!; r.x += dx; r.y += dy; outI[t] = r; }
    }
  };
  const parentOf = (id: string): Item | undefined => {
    const r = rOf(id);
    const c = pos.has(id) ? pos.get(id)! : { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    let best: Item | undefined;
    for (const z of zones) {
      if (z.id === id || moving.has(z.id)) continue;
      const zr = rect.get(z.id)!;
      if (!inside(c, zr) || (!pos.has(id) && area(zr) <= area(r))) continue;
      if (!best || area(zr) < area(rect.get(best.id)!)) best = z;
    }
    return best;
  };
  for (const root of roots) {
    let cur = root;
    for (let guard = 0; guard < 24; guard++) {
      const P = parentOf(cur);
      if (!P) break;
      const pr = rect.get(P.id)!;
      let r = rOf(cur);
      const top = pr.y + ZONE_HEAD + ZONE_PAD;
      if (cur === root && r.y < top) {
        const dy = up(top - r.y);
        if (mode === 'resize' && !pos.has(cur)) { const rr = rect.get(cur)!; rr.y += dy; rr.h = Math.max(MIN_H, rr.h - dy); outI[cur] = rr; }
        else shift(cur, 0, dy);
        r = rOf(cur);
      }
      const need = { l: r.x - ZONE_PAD, r: r.x + r.w + ZONE_PAD, b: r.y + r.h + ZONE_PAD };
      if (locked.has(P.id)) {
        if (cur !== root) break;
        let dx = 0, dy = 0;
        if (need.r > pr.x + pr.w) dx = -up(need.r - pr.x - pr.w);
        if (need.l + dx < pr.x) dx = up(pr.x - need.l);
        if (need.b > pr.y + pr.h) dy = Math.max(-up(need.b - pr.y - pr.h), top - r.y);
        shift(cur, dx, dy);
        break;
      }
      const x0 = Math.min(pr.x, down(need.l)), x1 = Math.max(pr.x + pr.w, up(need.r)), y1 = Math.max(pr.y + pr.h, up(need.b));
      if (x0 === pr.x && x1 === pr.x + pr.w && y1 === pr.y + pr.h) break;
      const nr = { x: x0, y: pr.y, w: x1 - x0, h: y1 - pr.y };
      rect.set(P.id, nr);
      outI[P.id] = nr;
      cur = P.id;
    }
  }
  return { devices: outD, items: outI };
}
