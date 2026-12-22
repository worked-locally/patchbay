import type { LabelSlot, RouteStyle } from '../model/types';

export interface Pt { x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number }
export interface Route { d: string; pts: Pt[] }

/**
 * Every route runs center to center. The icon's canvas-colored backing hides the part
 * under the icon, so a link always reads as attached to the middle of its node.
 */
export function route(a: Pt, b: Pt, style: RouteStyle): Route {
  const dx = b.x - a.x, dy = b.y - a.y;
  // Slight vertical bias: network diagrams read top-down.
  const vert = Math.abs(dy) >= Math.abs(dx) * 0.6;
  const pts: Pt[] = [];
  if (style === 'straight') {
    for (let i = 0; i <= 40; i++) pts.push({ x: a.x + (dx * i) / 40, y: a.y + (dy * i) / 40 });
    return { d: `M${a.x} ${a.y} L${b.x} ${b.y}`, pts };
  }
  if (style === 'orth') {
    // Vertical runs bend on a bus just under the upper device, so every cable a switch sends down
    // shares one horizontal line even when the devices below sit at different heights.
    const BUS = 48;
    const my = Math.min(a.y, b.y) + (Math.abs(dy) >= 2 * BUS ? BUS : Math.abs(dy) / 2), mx = (a.x + b.x) / 2;
    // Anything clearly below drops from the bus, however far to the side it sits.
    const down = vert || Math.abs(dy) >= 2 * BUS;
    const c = down
      ? [a, { x: a.x, y: my }, { x: b.x, y: my }, b]
      : [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b];
    let d = `M${c[0].x} ${c[0].y}`;
    for (let i = 1; i < 3; i++) {
      const p = c[i - 1], q = c[i], n = c[i + 1];
      const l1 = Math.hypot(q.x - p.x, q.y - p.y), l2 = Math.hypot(n.x - q.x, n.y - q.y);
      const r = Math.min(24, l1 / 2, l2 / 2);
      const ax = l1 ? q.x - ((q.x - p.x) / l1) * r : q.x, ay = l1 ? q.y - ((q.y - p.y) / l1) * r : q.y;
      const bx = l2 ? q.x + ((n.x - q.x) / l2) * r : q.x, by = l2 ? q.y + ((n.y - q.y) / l2) * r : q.y;
      // A squircle-style corner: the curve hugs the turn longer than a plain arc, like the icon frames.
      const k = 0.82;
      d += ` L${ax} ${ay} C${ax + (q.x - ax) * k} ${ay + (q.y - ay) * k} ${bx + (q.x - bx) * k} ${by + (q.y - by) * k} ${bx} ${by}`;
    }
    d += ` L${c[3].x} ${c[3].y}`;
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 20; j++)
        pts.push({ x: c[i].x + ((c[i + 1].x - c[i].x) * j) / 20, y: c[i].y + ((c[i + 1].y - c[i].y) * j) / 20 });
    pts.push(b);
    return { d, pts };
  }
  const c1 = vert ? { x: a.x, y: a.y + dy * 0.5 } : { x: a.x + dx * 0.5, y: a.y };
  const c2 = vert ? { x: b.x, y: b.y - dy * 0.5 } : { x: b.x - dx * 0.5, y: b.y };
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, u = 1 - t;
    pts.push({
      x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
      y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
    });
  }
  return { d: `M${a.x} ${a.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`, pts };
}

/** Length of a sampled path. */
export function pathLength(pts: Pt[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return n;
}

/** Point at a distance along a sampled path, from the start or the end. */
export function along(pts: Pt[], dist: number, fromEnd = false): Pt {
  const n = pts.length;
  const at = (i: number) => pts[fromEnd ? n - 1 - i : i];
  let acc = 0;
  for (let i = 1; i < n; i++) {
    const p = at(i - 1), q = at(i), seg = Math.hypot(q.x - p.x, q.y - p.y);
    if (acc + seg >= dist) {
      const t = seg ? (dist - acc) / seg : 0;
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    }
    acc += seg;
  }
  return at(n - 1);
}

export const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export const ICON = 56; // icon size on the canvas
export const SLOTS: LabelSlot[] = ['right', 'top', 'bottom', 'left'];

export function labelSize(name: string, ip: string) {
  return { w: Math.max(name.length * 7.1, ip.length * 6.9, 24) + 6, h: 32 };
}

export function slotBox(c: Pt, slot: LabelSlot, w: number, h: number): Box & { align: 'start' | 'middle' | 'end' } {
  if (slot === 'left') return { x: c.x - 36 - w, y: c.y - h / 2, w, h, align: 'end' };
  if (slot === 'top') return { x: c.x - w / 2, y: c.y - 34 - h, w, h, align: 'middle' };
  if (slot === 'bottom') return { x: c.x - w / 2, y: c.y + 34, w, h, align: 'middle' };
  return { x: c.x + 36, y: c.y - h / 2, w, h, align: 'start' };
}

/** Magnet: a released label snaps to the nearest slot when close, else stays on a short leash. */
export function snapLabel(off: Pt, w: number, h: number): { slot: LabelSlot } | { dx: number; dy: number } {
  const cx = off.x + w / 2, cy = off.y + h / 2;
  let best: LabelSlot = 'right', bd = Infinity;
  for (const s of SLOTS) {
    const b = slotBox({ x: 0, y: 0 }, s, w, h);
    const d = Math.hypot(b.x + b.w / 2 - cx, b.y + b.h / 2 - cy);
    if (d < bd) { bd = d; best = s; }
  }
  if (bd < 46) return { slot: best };
  const dist = Math.hypot(cx, cy), max = 120, f = dist > max ? max / dist : 1;
  return { dx: cx * f - w / 2, dy: cy * f - h / 2 };
}
