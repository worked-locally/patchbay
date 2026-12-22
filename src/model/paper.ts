import type { Diagram } from './types';
import { box } from './items';

/** Paper sizes in inches, portrait. */
export const PAPERS = {
  letter: { label: 'Letter', w: 8.5, h: 11 },
  legal: { label: 'Legal', w: 8.5, h: 14 },
  tabloid: { label: 'Tabloid', w: 11, h: 17 },
  a4: { label: 'A4', w: 8.27, h: 11.69 },
  a3: { label: 'A3', w: 11.69, h: 16.54 },
} as const;
export type PaperSize = keyof typeof PAPERS;
export type Orient = 'portrait' | 'landscape';

/**
 * A page's sheet of paper, laid over the drawing as a frame. Nothing in the drawing moves for it:
 * the sheet sits at x/y in world units and `scale` says how big the drawing prints (1 = 100%).
 */
export interface Paper {
  /** Paper mode is on: the sheet shows on the canvas. Off keeps the setup for next time. */
  on: boolean;
  size: PaperSize;
  orient: Orient;
  x: number;
  y: number;
  scale: number;
}

/** CSS pixels per inch: 100% prints one world unit as one CSS pixel. */
export const DPI = 96;
/** Margin around the print area, inches. */
export const MARGIN = 0.4;
/** Below this the hostnames get hard to read on paper. */
export const READABLE = 0.6;
export const MIN_SCALE = 0.1, MAX_SCALE = 2;

export interface Rect { x: number; y: number; w: number; h: number }

/** Paper size in inches for an orientation. */
export function inches(size: PaperSize, orient: Orient): { w: number; h: number } {
  const p = PAPERS[size];
  return orient === 'portrait' ? { w: p.w, h: p.h } : { w: p.h, h: p.w };
}

/** "11 × 8.5 in" or "297 × 210 mm" for an orientation. */
export function dims(size: PaperSize, orient: Orient): string {
  const i = inches(size, orient);
  return size.startsWith('a') ? `${Math.round(i.w * 25.4)} × ${Math.round(i.h * 25.4)} mm` : `${i.w} × ${i.h} in`;
}

/** The whole sheet, in world units. */
export function sheetRect(p: Paper): Rect {
  const i = inches(p.size, p.orient);
  return { x: p.x, y: p.y, w: (i.w * DPI) / p.scale, h: (i.h * DPI) / p.scale };
}

/** The printable area inside the margins, in world units. */
export function printArea(p: Paper): Rect {
  const s = sheetRect(p), m = (MARGIN * DPI) / p.scale;
  return { x: s.x + m, y: s.y + m, w: s.w - 2 * m, h: s.h - 2 * m };
}

/**
 * Where the drawing actually is: devices, zones, shapes and notes, plus any boxes the layout drew around them
 * (labels and port tags, which can reach well past a device).
 */
export function drawingBounds(d: Diagram, extra: Rect[] = []): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (a: number, b: number, c: number, e: number) => { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, e); };
  for (const v of d.devices) add(v.x - 70, v.y - 44, v.x + 70, v.y + 72);
  for (const it of d.items ?? []) { const b = box(it); add(b.x, b.y, b.x + b.w, b.y + b.h); }
  if (x0 === Infinity) return null;
  for (const b of extra) add(b.x, b.y, b.x + b.w, b.y + b.h);
  const pad = 16;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

/** The scale that fits a rectangle inside a sheet's print area. Never enlarges past 100%. */
export function fitScale(r: Rect, size: PaperSize, orient: Orient): number {
  const i = inches(size, orient);
  const s = Math.min(((i.w - 2 * MARGIN) * DPI) / r.w, ((i.h - 2 * MARGIN) * DPI) / r.h, 1);
  return Math.max(MIN_SCALE, Math.floor(s * 100) / 100);
}

/** Portrait or landscape, whichever holds this shape at the larger scale. */
export function bestOrient(r: Rect, size: PaperSize): Orient {
  return fitScale(r, size, 'landscape') > fitScale(r, size, 'portrait') ? 'landscape' : 'portrait';
}

/** A sheet centered on a rectangle at a given scale. */
export function centeredOn(r: Rect, size: PaperSize, orient: Orient, scale: number, on = true): Paper {
  const i = inches(size, orient);
  const w = (i.w * DPI) / scale, h = (i.h * DPI) / scale;
  return { on, size, orient, scale, x: Math.round(r.x + r.w / 2 - w / 2), y: Math.round(r.y + r.h / 2 - h / 2) };
}

/** Canvas -> Paper: a sheet dropped centered on the drawing, turned to suit its shape, scaled to fit. */
export function fitPaper(d: Diagram, size: PaperSize = 'letter', orient?: Orient, extra: Rect[] = []): Paper {
  const r = drawingBounds(d, extra) ?? { x: 0, y: 0, w: 600, h: 400 };
  const o = orient ?? bestOrient(r, size);
  return centeredOn(r, size, o, fitScale(r, size, o));
}

/** Same sheet, new size or orientation: keeps its center and its scale. */
export function reshape(p: Paper, size: PaperSize, orient: Orient): Paper {
  const s = sheetRect(p);
  return centeredOn(s, size, orient, p.scale, p.on);
}

/** Same sheet center, new scale. */
export function rescale(p: Paper, scale: number): Paper {
  const s = sheetRect(p);
  return centeredOn(s, p.size, p.orient, Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale)), p.on);
}

/**
 * Tiling: the print areas of the sheets needed to print a rectangle at a scale, row by row,
 * centered on it so the overhang is shared on both sides.
 */
export function tiles(r: Rect, size: PaperSize, orient: Orient, scale: number): Rect[] {
  const i = inches(size, orient);
  const aw = ((i.w - 2 * MARGIN) * DPI) / scale, ah = ((i.h - 2 * MARGIN) * DPI) / scale;
  const cols = Math.max(1, Math.ceil(r.w / aw - 0.001)), rows = Math.max(1, Math.ceil(r.h / ah - 0.001));
  const x0 = r.x + r.w / 2 - (cols * aw) / 2, y0 = r.y + r.h / 2 - (rows * ah) / 2;
  const out: Rect[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) out.push({ x: x0 + x * aw, y: y0 + y * ah, w: aw, h: ah });
  return out;
}

/** The smallest sheet, of the usual sizes, that prints a rectangle at a readable scale on one page. */
export function biggerSheet(r: Rect, from: PaperSize): PaperSize | null {
  const order: PaperSize[] = from.startsWith('a') ? ['a4', 'a3'] : ['letter', 'legal', 'tabloid'];
  for (const s of order) {
    if (order.indexOf(s) <= order.indexOf(from)) continue;
    if (fitScale(r, s, bestOrient(r, s)) >= READABLE) return s;
  }
  return null;
}

/** A paper setup read from a file, or undefined if it is not one. */
export function cleanPaper(v: unknown): Paper | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const p = v as Record<string, unknown>;
  if (typeof p.size !== 'string' || !(p.size in PAPERS)) return undefined;
  if (!['x', 'y', 'scale'].every((k) => Number.isFinite(p[k] as number)) || (p.scale as number) <= 0) return undefined;
  return { on: !!p.on, size: p.size as PaperSize, orient: p.orient === 'landscape' ? 'landscape' : 'portrait', x: p.x as number, y: p.y as number, scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, p.scale as number)) };
}
