import { arrange } from '../geometry/arrange';
import { clearZones, lockedSet, refitZones, zoneMap } from '../model/items';
import { zoneTidy } from '../geometry/zonetidy';
import type { Diagram } from '../model/types';
import { withoutTunnels } from '../model/tunnels';
import { useStore } from '../store';
import { canvasApi } from '../components/Canvas';


let running = 0;

/**
 * Where Tidy puts things, without moving anything. A whole page with zones is laid out zone-first (each zone a
 * block, blocks tiled); a page without zones, or a selection, gets the plain tree plus the zone clean-up pass.
 */
export function tidyTargets(page: Diagram, ids: string[] = []): { target: Record<string, { x: number; y: number }>; boxes: Record<string, { x: number; y: number; w: number; h: number }> } {
  const d = withoutTunnels(page);  // tunnels never pull devices around
  const z = ids.length ? null : zoneTidy(d);
  if (z) return { target: z.devices, boxes: z.zones };
  // Then nothing may sit on a zone it isn't in, name strips included, and side-by-side zones keep apart.
  const locked = lockedSet(d);
  const free = new Set(d.devices.filter((x) => !locked.has(x.id) && (!ids.length || ids.includes(x.id))).map((x) => x.id));
  const target = clearZones(d, arrange(d, ids, zoneMap(d)), free, d.gridSize / 2);
  // Zones follow their devices: re-fitted around them once Tidy is done.
  return { target, boxes: refitZones(d, target, d.gridSize / 2) };
}

/** Is every moved device still on screen (with a margin for its label)? */
function inView(target: Record<string, { x: number; y: number }>): boolean {
  const v = useStore.getState().viewport;
  const el = document.querySelector('.canvas');
  if (!el) return true;
  const r = el.getBoundingClientRect();
  return Object.values(target).every((p) => {
    const sx = p.x * v.zoom + v.x, sy = p.y * v.zoom + v.y;
    return sx > 80 && sy > 40 && sx < r.width - 120 && sy < r.height - 60;
  });
}

/** Tidy the selection (or the whole page) and glide the devices into place. One undo step. Returns how many moved. */
export function tidyUp(): number {
  const st = useStore.getState();
  if (st.pageLocked()) return 0;
  const sel = st.selection;
  const ids = sel?.type === 'devices' && sel.ids.length > 1 ? sel.ids : [];
  const d = st.diagram;
  const { target, boxes } = tidyTargets(d, ids);
  const moving = Object.keys(target);
  const ifrom = new Map((d.items ?? []).map((x) => [x.id, x]));
  // Cables follow the project's cable style: in Auto, everything a switch sends down already runs as a bus.
  if (!moving.length && !Object.keys(boxes).length) return 0;
  const from: Record<string, { x: number; y: number }> = {};
  for (const dev of d.devices) if (target[dev.id]) from[dev.id] = { x: dev.x, y: dev.y };
  st.checkpoint();
  cancelAnimationFrame(running);
  const t0 = performance.now(), ms = 320;
  const ease = (t: number) => 1 - Math.pow(1 - t, 3);
  const step = (now: number) => {
    // A frame's timestamp can be earlier than t0, and a negative t eases backwards (zones went inside out).
    const t = Math.max(0, Math.min(1, (now - t0) / ms)), k = ease(t);
    const pos: Record<string, { x: number; y: number }> = {};
    for (const id of moving) pos[id] = t >= 1 ? target[id] : { x: from[id].x + (target[id].x - from[id].x) * k, y: from[id].y + (target[id].y - from[id].y) * k };
    const ipos: Record<string, { x: number; y: number; w: number; h: number }> = {};
    for (const [id, b] of Object.entries(boxes)) {
      const o = ifrom.get(id)!;
      ipos[id] = t >= 1 ? b : { x: o.x + (b.x - o.x) * k, y: o.y + (b.y - o.y) * k, w: o.w + (b.w - o.w) * k, h: o.h + (b.h - o.h) * k };
    }
    useStore.getState().moveDevices(pos, false, ipos);
    if (t < 1) running = requestAnimationFrame(step);
    // A whole-page tidy can grow past the view: frame it.
    else if (!ids.length && !inView(target)) canvasApi.fit();
  };
  running = requestAnimationFrame(step);
  return moving.length;
}
