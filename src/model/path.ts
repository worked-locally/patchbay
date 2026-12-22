import type { DeviceKind, Diagram } from './types';

/** End gear can start or finish a trace but never carries one through: a dual-homed server is not a switch. */
const DEAD_END = new Set<DeviceKind>(['server', 'endpoint', 'printer', 'camera', 'vmwin', 'vmlinux', 'vmwinsrv', 'vmlinuxsrv']);

export interface Trace { devices: string[]; links: string[]; hops: number }

/**
 * Every shortest cabled route between two devices (redundant paths light up together).
 * Counts cable hops only: tunnels are not cables, and this is not the routing table.
 */
export function tracePath(d: Diagram, a: string, b: string): Trace | null {
  const kind = new Map(d.devices.map((x) => [x.id, x.kind]));
  if (a === b || !kind.has(a) || !kind.has(b)) return null;
  const cables = d.links.filter((l) => !l.tunnel && kind.has(l.a) && kind.has(l.b));
  const next = new Map<string, string[]>();
  for (const l of cables) {
    next.set(l.a, [...(next.get(l.a) ?? []), l.b]);
    next.set(l.b, [...(next.get(l.b) ?? []), l.a]);
  }
  const distances = (from: string) => {
    const dist = new Map([[from, 0]]);
    const queue = [from];
    for (let i = 0; i < queue.length; i++) {
      const u = queue[i];
      if (u !== from && DEAD_END.has(kind.get(u)!)) continue;
      for (const v of next.get(u) ?? []) if (!dist.has(v)) { dist.set(v, dist.get(u)! + 1); queue.push(v); }
    }
    return dist;
  };
  const fromA = distances(a), fromB = distances(b);
  const hops = fromA.get(b);
  if (hops === undefined) return null;
  const through = (u: string) => u === a || u === b || !DEAD_END.has(kind.get(u)!);
  const step = (u: string, v: string) => through(u) && through(v) && (fromA.get(u) ?? Infinity) + 1 + (fromB.get(v) ?? Infinity) === hops;
  const links = cables.filter((l) => step(l.a, l.b) || step(l.b, l.a));
  return { devices: [...new Set(links.flatMap((l) => [l.a, l.b]))], links: links.map((l) => l.id), hops };
}
