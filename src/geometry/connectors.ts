import { box } from '../model/items';
import type { Connector, Item } from '../model/types';
import { ICON, type Box, type Pt } from './route';

export interface ArrowView {
  id: string;
  d: string;
  pts: Pt[];
  mid: Pt;
  /** Arrowheads: tip position and the way it points, in degrees. */
  heads: { x: number; y: number; angle: number }[];
  color?: string;
  dash?: boolean;
  label?: string;
}

/** What a connector's end attaches to: its bounding box and the outline the arrow stops at. */
export interface End { box: Box; poly: Pt[] }

const GAP = 6;
const rectPoly = (b: Box): Pt[] => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
export const rectEnd = (b: Box): End => ({ box: b, poly: rectPoly(b) });
export const deviceEnd = (p: Pt): End => rectEnd({ x: p.x - ICON / 2, y: p.y - ICON / 2, w: ICON, h: ICON });

export function itemEnd(it: Item): End {
  const b = box(it);
  if (it.type === 'shape' && it.shape === 'triangle')
    return { box: b, poly: [{ x: b.x + b.w / 2, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }] };
  if (it.type === 'shape' && it.shape === 'circle')
    return { box: b, poly: Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return { x: b.x + b.w / 2 + Math.cos(a) * b.w / 2, y: b.y + b.h / 2 + Math.sin(a) * b.h / 2 }; }) };
  return rectEnd(b);
}

/** Where a ray from `o` in direction `u` last crosses the outline, pushed out by the gap. */
function exit(e: End, o: Pt, u: Pt): Pt {
  let best = 0;
  e.poly.forEach((p, i) => {
    const q = e.poly[(i + 1) % e.poly.length];
    const ex = q.x - p.x, ey = q.y - p.y, den = u.x * ey - u.y * ex;
    if (Math.abs(den) < 1e-9) return;
    const t = ((p.x - o.x) * ey - (p.y - o.y) * ex) / den, s = ((p.x - o.x) * u.y - (p.y - o.y) * u.x) / den;
    if (t > best && s >= -1e-9 && s <= 1 + 1e-9) best = t;
  });
  return { x: o.x + u.x * (best + GAP), y: o.y + u.y * (best + GAP) };
}

const centre = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const deg = (from: Pt, to: Pt) => (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
const sample = (pts: Pt[]) => pts.slice(1).flatMap((q, i) => Array.from({ length: 21 }, (_, j) => ({ x: pts[i].x + ((q.x - pts[i].x) * j) / 20, y: pts[i].y + ((q.y - pts[i].y) * j) / 20 })));
const n = (v: number) => +v.toFixed(2);

/** A straight arrow: level or upright when the two ends line up, else centre to centre. */
function straight(a: End, b: End): { d: string; pts: Pt[]; mid: Pt; from: Pt; to: Pt } | null {
  const A = a.box, B = b.box, ca = centre(A), cb = centre(B);
  const top = Math.max(A.y, B.y), bottom = Math.min(A.y + A.h, B.y + B.h);
  const left = Math.max(A.x, B.x), right = Math.min(A.x + A.w, B.x + B.w);
  let p: Pt, q: Pt;
  if (bottom - top > 4 && right <= left) {
    const y = (top + bottom) / 2, s = cb.x > ca.x ? 1 : -1;
    p = exit(a, { x: ca.x, y }, { x: s, y: 0 }); q = exit(b, { x: cb.x, y }, { x: -s, y: 0 });
  } else if (right - left > 4 && bottom <= top) {
    const x = (left + right) / 2, s = cb.y > ca.y ? 1 : -1;
    p = exit(a, { x, y: ca.y }, { x: 0, y: s }); q = exit(b, { x, y: cb.y }, { x: 0, y: -s });
  } else {
    const len = Math.hypot(cb.x - ca.x, cb.y - ca.y);
    if (!len) return null;
    const u = { x: (cb.x - ca.x) / len, y: (cb.y - ca.y) / len };
    p = exit(a, ca, u); q = exit(b, cb, { x: -u.x, y: -u.y });
  }
  // Ends that overlap leave nothing to draw.
  if ((q.x - p.x) * (cb.x - ca.x) + (q.y - p.y) * (cb.y - ca.y) <= 0) return null;
  return { d: `M${n(p.x)} ${n(p.y)}L${n(q.x)} ${n(q.y)}`, pts: [p, q], mid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, from: p, to: q };
}

/** A second arrow between the same two things loops around underneath (or beside), so both can be read. */
function loop(a: End, b: End, k: number): { d: string; pts: Pt[]; mid: Pt; from: Pt; to: Pt } {
  const A = a.box, B = b.box, ca = centre(A), cb = centre(B), out = 34 + (k - 1) * 22, r = 12;
  if (Math.abs(cb.x - ca.x) >= Math.abs(cb.y - ca.y)) {
    // Off centre, toward each other, so the loop doesn't run into an arrow that leaves the same side.
    const toward = cb.x > ca.x ? 1 : -1, off = (w: number) => Math.min(20, w / 5);
    const p = exit(a, { x: ca.x + toward * off(A.w), y: ca.y }, { x: 0, y: 1 }), q = exit(b, { x: cb.x - toward * off(B.w), y: cb.y }, { x: 0, y: 1 });
    const y = Math.max(A.y + A.h, B.y + B.h) + out, s = q.x > p.x ? 1 : -1;
    return {
      d: `M${n(p.x)} ${n(p.y)}V${n(y - r)}Q${n(p.x)} ${n(y)} ${n(p.x + s * r)} ${n(y)}H${n(q.x - s * r)}Q${n(q.x)} ${n(y)} ${n(q.x)} ${n(y - r)}V${n(q.y)}`,
      pts: [p, { x: p.x, y }, { x: q.x, y }, q], mid: { x: (p.x + q.x) / 2, y }, from: { x: q.x, y }, to: { x: p.x, y },
    };
  }
  const toward = cb.y > ca.y ? 1 : -1, off = (h: number) => Math.min(20, h / 5);
  const p = exit(a, { x: ca.x, y: ca.y + toward * off(A.h) }, { x: 1, y: 0 }), q = exit(b, { x: cb.x, y: cb.y - toward * off(B.h) }, { x: 1, y: 0 });
  const x = Math.max(A.x + A.w, B.x + B.w) + out, s = q.y > p.y ? 1 : -1;
  return {
    d: `M${n(p.x)} ${n(p.y)}H${n(x - r)}Q${n(x)} ${n(p.y)} ${n(x)} ${n(p.y + s * r)}V${n(q.y - s * r)}Q${n(x)} ${n(q.y)} ${n(x - r)} ${n(q.y)}H${n(q.x)}`,
    pts: [p, { x, y: p.y }, { x, y: q.y }, q], mid: { x, y: (p.y + q.y) / 2 }, from: { x, y: q.y }, to: { x, y: p.y },
  };
}

/** Every connector that can be drawn. `endOf` returns null for an end that isn't on screen. */
export function arrows(list: Connector[], endOf: (id: string) => End | null): ArrowView[] {
  const seen = new Map<string, number>();
  const out: ArrowView[] = [];
  for (const c of list) {
    const a = endOf(c.a), b = endOf(c.b);
    if (!a || !b) continue;
    const key = [c.a, c.b].sort().join('|'), k = seen.get(key) ?? 0;
    seen.set(key, k + 1);
    const g = k ? loop(a, b, k) : straight(a, b);
    if (!g) continue;
    const [first, last] = [g.pts[0], g.pts[g.pts.length - 1]];
    // `from` is the point the last leg comes from, `to` the point the first leg goes to.
    const heads = c.heads === 'none' ? [] : [{ ...last, angle: deg(g.from, last) }];
    if (c.heads === 'both') heads.push({ ...first, angle: deg(g.to, first) });
    out.push({ id: c.id, d: g.d, pts: sample(g.pts), mid: g.mid, heads, color: c.color, dash: c.dash, label: c.label });
  }
  return out;
}
