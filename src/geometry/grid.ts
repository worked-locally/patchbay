/**
 * A coarse bucket grid, so placing labels and tags only weighs up what is nearby instead of
 * everything on the page. Queries come back in insertion order, so scores add up exactly as a
 * full scan would.
 */
import type { Box } from './route';

export class Grid {
  private cells = new Map<number, number[]>();
  private boxes: Box[] = [];
  private cell: number;
  constructor(cell = 128) { this.cell = cell; }

  private each(b: Box, fn: (key: number) => void) {
    const c = this.cell;
    const x1 = Math.floor((b.x + b.w) / c), y1 = Math.floor((b.y + b.h) / c);
    for (let x = Math.floor(b.x / c); x <= x1; x++) for (let y = Math.floor(b.y / c); y <= y1; y++) fn(x * 100003 + y);
  }

  /** Add or move entry `i`. A box parked far off the page (x of -1e9) is simply left out. */
  set(i: number, b: Box) {
    const old = this.boxes[i];
    if (old && old.x > -1e8) this.each(old, (k) => { const list = this.cells.get(k)!; list.splice(list.indexOf(i), 1); });
    this.boxes[i] = b;
    if (b.x > -1e8) this.each(b, (k) => { const list = this.cells.get(k); if (list) list.push(i); else this.cells.set(k, [i]); });
  }

  /** Entries that may touch `b`, in insertion order. */
  near(b: Box): number[] {
    const seen = new Set<number>();
    this.each(b, (k) => { const list = this.cells.get(k); if (list) for (const i of list) seen.add(i); });
    return seen.size > 1 ? [...seen].sort((p, q) => p - q) : [...seen];
  }
}
