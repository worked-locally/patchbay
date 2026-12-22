import type { Pt } from './route';

/** How close (world units) a click must be to a cable for it to count as under the pointer. */
const REACH = 9;

function distance(p: Pt, pts: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t));
  }
  return best;
}

/**
 * Cables to a column of devices run on top of each other, so the one drawn last used to win every click.
 * Among all the cables under the pointer, take the one whose lower end is the next one down from the click.
 */
export function pickCable(links: { id: string; pts: Pt[]; tube?: unknown; foldOf?: string }[], p: Pt, clicked: string): string {
  const hit = links.find((l) => l.id === clicked);
  if (!hit || hit.tube || hit.foldOf) return clicked;
  let best = clicked, score = Infinity;
  for (const l of links) {
    if (l.tube || l.foldOf || distance(p, l.pts) > REACH) continue;
    const a = l.pts[0], b = l.pts[l.pts.length - 1];
    const low = a.y > b.y ? a : b;
    // Half an icon of slack, so a click level with a device still means that device.
    if (low.y < p.y - 28) continue;
    const d = Math.hypot(low.x - p.x, low.y - p.y);
    if (d < score) { score = d; best = l.id; }
  }
  return best;
}
