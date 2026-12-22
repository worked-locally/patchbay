import type { Bundle, DeviceKind, Diagram, Link } from '../model/types';
import { TIER } from './arrange';

type Side = 'up' | 'down' | 'left' | 'right';

/**
 * A loom only ever carries downlinks: from a device to an AP, server, phone, PC, printer, camera or VM below it.
 * Uplinks and gear-to-gear cables (switch to core, core to firewall, router to ISP) never fold into a stack.
 */
export function isDownlink(hub: DeviceKind, far: DeviceKind): boolean {
  return TIER[far] >= 5 && TIER[hub] < TIER[far];
}

/** The upper end of a link that can be looped into a loom, or null. */
export function loomHub(l: Link, kind: (id: string) => DeviceKind | undefined): string | null {
  const a = kind(l.a), b = kind(l.b);
  if (!a || !b) return null;
  if (isDownlink(a, b)) return l.a;
  if (isDownlink(b, a)) return l.b;
  return null;
}

/** Which side of a device a link leaves from, by the direction of its far end. */
export function sideOf(from: { x: number; y: number }, to: { x: number; y: number }): Side {
  const dx = to.x - from.x, dy = to.y - from.y;
  // Same vertical bias as routing: diagrams read top-down.
  if (Math.abs(dy) >= Math.abs(dx) * 0.6) return dy >= 0 ? 'down' : 'up';
  return dx >= 0 ? 'right' : 'left';
}

/**
 * Manual looms plus, when auto-bundle is on, one loom for every device side with
 * at least `at` links that are not already bundled or opted out.
 */
export function effectiveBundles(d: Diagram): Bundle[] {
  const devs = new Map(d.devices.map((x) => [x.id, x]));
  const links = new Set(d.links.map((l) => l.id));
  const byId = new Map(d.links.map((l) => [l.id, l]));
  const kindOf = (id: string) => devs.get(id)?.kind;
  // Older files may hold looms that swallowed uplinks: keep only their downlinks.
  const manual = (d.bundles ?? [])
    .map((b) => ({ ...b, links: b.links.filter((x) => links.has(x) && loomHub(byId.get(x)!, kindOf) === b.hub) }))
    .filter((b) => b.links.length > 1 && devs.has(b.hub));
  const auto = d.autoBundle;
  if (!auto?.on) return manual;
  const at = Math.max(2, Math.round(auto.at || 5));
  const claimed = new Set(manual.flatMap((b) => b.links));
  const free = d.links.filter((l) => !claimed.has(l.id) && !l.noBundle && devs.has(l.a) && devs.has(l.b));
  // Busiest devices first, so a switch claims its downlinks before an endpoint could.
  const degree = new Map<string, number>();
  for (const l of free) { degree.set(l.a, (degree.get(l.a) ?? 0) + 1); degree.set(l.b, (degree.get(l.b) ?? 0) + 1); }
  const order = [...degree.keys()].sort((x, y) => degree.get(y)! - degree.get(x)!);
  const out = [...manual];
  for (const hub of order) {
    const H = devs.get(hub)!;
    const bySide = new Map<Side, string[]>();
    for (const l of free) {
      if (claimed.has(l.id) || (l.a !== hub && l.b !== hub)) continue;
      const other = devs.get(l.a === hub ? l.b : l.a)!;
      if (!isDownlink(H.kind, other.kind)) continue;
      const s = sideOf(H, other);
      bySide.set(s, [...(bySide.get(s) ?? []), l.id]);
    }
    for (const [side, ids] of bySide) {
      if (ids.length < at) continue;
      ids.forEach((x) => claimed.add(x));
      out.push({ id: `auto-${hub}-${side}`, hub, links: ids });
    }
  }
  return out;
}

/** Looms that a set of devices belongs to, as hub or as a far end. */
export function loomsTouching(d: Diagram, ids: string[]): Bundle[] {
  const S = new Set(ids);
  const byId = new Map(d.links.map((l) => [l.id, l]));
  return effectiveBundles(d).filter((b) => S.has(b.hub) || b.links.some((x) => { const l = byId.get(x); return !!l && (S.has(l.a) || S.has(l.b)); }));
}


/**
 * With only a switch selected: bundle its downlinks side by side, like auto-bundle does,
 * leaving out uplinks to other network gear.
 */
export function sideBundles(d: Diagram, hub: string, newId: () => string): Bundle[] {
  const devs = new Map(d.devices.map((x) => [x.id, x]));
  const H = devs.get(hub);
  if (!H) return [];
  const taken = new Set(effectiveBundles(d).flatMap((b) => b.links));
  const bySide = new Map<string, string[]>();
  for (const l of d.links) {
    if ((l.a !== hub && l.b !== hub) || taken.has(l.id)) continue;
    const other = devs.get(l.a === hub ? l.b : l.a);
    if (!other || !isDownlink(H.kind, other.kind)) continue;
    const s = sideOf(H, other);
    bySide.set(s, [...(bySide.get(s) ?? []), l.id]);
  }
  return [...bySide.values()].filter((x) => x.length > 1).map((links) => ({ id: newId(), hub, links }));
}
