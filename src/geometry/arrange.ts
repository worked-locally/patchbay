import type { Device, DeviceKind, Diagram } from '../model/types';

type Pos = { x: number; y: number };

/** Rows from the top: WAN first, end devices last. */
export const TIER: Record<DeviceKind, number> = {
  cloud: 0, router: 1, voicegw: 1, firewall: 2, l3: 3,
  switch: 4, wlc: 4, hypervisor: 4,
  ap: 5, server: 5, vmwinsrv: 5, vmlinuxsrv: 5, phone: 5.5,
  endpoint: 6, vmwin: 6, vmlinux: 6, printer: 6, camera: 6,
};
/** Side-by-side order under one parent, so the same kinds sit together. */
const ORDER: DeviceKind[] = [
  'cloud', 'router', 'voicegw', 'firewall', 'l3', 'switch', 'wlc', 'hypervisor', 'server', 'vmwinsrv', 'vmlinuxsrv',
  'ap', 'phone', 'endpoint', 'vmwin', 'vmlinux', 'printer', 'camera',
];
const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

type Block = { w: number; h: number; at: Map<string, Pos> };

/**
 * A clean tree for the given devices (all of them when `ids` is empty): WAN at the top,
 * then firewall, core, access switches, and the end devices in rows under their switch,
 * with each PC right under the phone it plugs into. Locked devices stay where they are
 * and the tree is shifted to meet them. Returns new centers for the devices that move.
 */
export function arrange(d: Diagram, ids: string[] = [], zoneOf: Map<string, string> = new Map()): Record<string, Pos> {
  const scope = new Map(d.devices.filter((x) => !ids.length || ids.includes(x.id)).map((x) => [x.id, x]));
  if (scope.size < 2 && !ids.length) return {};
  // Tidying a selection: the devices it hangs off (its switch, say) join as fixed anchors.
  const fixed = new Set(d.devices.filter((x) => x.locked).map((x) => x.id));
  if (ids.length) {
    const all = new Map(d.devices.map((x) => [x.id, x]));
    for (const l of d.links)
      for (const [me, other] of [[l.a, l.b], [l.b, l.a]])
        if (scope.has(me) && !ids.includes(other) && all.has(other) && !scope.has(other)) {
          const o = all.get(other)!;
          // Only an upstream device anchors: never pull in an end device from outside.
          if (TIER[o.kind] < TIER[scope.get(me)!.kind]) { scope.set(other, o); fixed.add(other); }
        }
  }
  if (scope.size < 2) return {};
  const { raw, roots } = layoutRaw(d, scope, fixed, zoneOf);
  // Anchor: a fixed device (locked, or the switch a selection hangs off), else the top device stays put.
  const anchor = roots.find((r) => fixed.has(r.id)) ?? [...scope.values()].find((x) => fixed.has(x.id)) ?? roots[0];
  const a = raw.get(anchor.id)!;
  const half = d.gridSize / 2;
  const snap = (v: number) => Math.round(v / half) * half;
  const out: Record<string, Pos> = {};
  for (const [k, p] of raw) {
    const dev = scope.get(k)!;
    if (fixed.has(k)) continue;
    const np = { x: anchor.x + snap(p.x - a.x), y: anchor.y + snap(p.y - a.y) };
    if (np.x !== dev.x || np.y !== dev.y) out[k] = np;
  }
  return out;
}


/**
 * The tree layout itself, in pixels relative to an arbitrary origin, for exactly the devices in `scope`.
 * Devices in `fixed` are never made co-roots. Shared by the whole-page Tidy and the zone-first Tidy (`pairs`).
 */
export function layoutRaw(d: Diagram, scope: Map<string, Device>, fixed: Set<string> = new Set(), zoneOf: Map<string, string> = new Map(), pairs = false, first: Set<string> = new Set()): { raw: Map<string, Pos>; roots: Device[] } {
  const nbr = new Map<string, Set<string>>([...scope.keys()].map((k) => [k, new Set()]));
  for (const l of d.links) if (scope.has(l.a) && scope.has(l.b) && l.a !== l.b) { nbr.get(l.a)!.add(l.b); nbr.get(l.b)!.add(l.a); }
  const sortKids = (xs: Device[]) => xs.sort((p, q) => ORDER.indexOf(p.kind) - ORDER.indexOf(q.kind) || natural(p.hostname, q.hostname));
  // WAN head: a router whose only cables here go to a carrier cloud that also reaches other routers
  // (the HQ end of an MPLS, say) sits on top, with the cloud under it and the branches below that.
  const head = new Set<string>();
  for (const r of scope.values()) {
    if (r.kind !== 'router') continue;
    const ns = [...nbr.get(r.id)!].map((n) => scope.get(n)!);
    if (!ns.length || !ns.every((n) => n.kind === 'cloud')) continue;
    if (ns.some((c) => [...nbr.get(c.id)!].some((m) => m !== r.id && scope.get(m)!.kind === 'router'))) head.add(r.id);
  }
  const rank = (p: Device) => (head.has(p.id) ? -1 : TIER[p.kind]);
  const top = (p: Device, q: Device) => rank(p) - rank(q) || p.y - q.y || p.x - q.x;

  // Spanning trees, one per connected group, rooted at the highest-tier device.
  const parent = new Map<string, string | null>();
  const roots: Device[] = [];
  // `first`: devices whose uplink is outside the scope (a branch router cabled to the carrier) start the tree,
  // so a local ISP cloud hangs off its router instead of sitting on top of it.
  for (const start of [...scope.values()].sort((p, q) => Number(first.has(q.id)) - Number(first.has(p.id)) || top(p, q))) {
    if (parent.has(start.id)) continue;
    roots.push(start);
    parent.set(start.id, null);
    const queue = [start.id];
    while (queue.length) {
      const id = queue.shift()!;
      const next = [...nbr.get(id)!].filter((n) => !parent.has(n)).map((n) => scope.get(n)!).sort(top);
      for (const n of next) { parent.set(n.id, id); queue.push(n.id); }
    }
  }
  // A redundant pair with no cable between them (two spines, two cores) both belong on top: the
  // second one would otherwise hang under the first one's child. It joins its tree's root as a
  // co-root on the top row, and anything only it reaches moves up to sit with the root's children.
  const rootOf = (id: string) => { let r = id; while (parent.get(r)) r = parent.get(r)!; return r; };
  const coRoots = new Map<string, Device[]>();
  for (const dev of [...scope.values()].sort(top)) {
    const p = parent.get(dev.id);
    // Clouds keep their old spot: a second ISP hangs off its own edge router.
    if (!p || dev.kind === 'cloud' || head.has(dev.id) || fixed.has(dev.id)) continue;
    const root = scope.get(rootOf(dev.id))!;
    if (rank(dev) >= rank(scope.get(p)!) || rank(dev) !== rank(root) || head.has(root.id)) continue;
    coRoots.set(root.id, [...(coRoots.get(root.id) ?? []), dev]);
    for (const [k, q] of parent) if (q === dev.id) parent.set(k, root.id);
    parent.delete(dev.id);
  }
  // Zone-first Tidy only: a redundant pair cabled to each other (fw-01/fw-02, core-01/core-02) sits side by side,
  // not one under the other. The second one counts as a pair, not a daisy chain, when it has its own uplink.
  if (pairs) for (const dev of [...scope.values()].sort(top)) {
    const p = parent.get(dev.id);
    if (!p || dev.kind === 'cloud' || fixed.has(dev.id) || rank(scope.get(p)!) !== rank(dev)) continue;
    if (![...nbr.get(dev.id)!].some((n) => rank(scope.get(n)!) < rank(dev))) continue;
    let q: string | null | undefined = p;
    while (q && rank(scope.get(q)!) === rank(dev)) q = parent.get(q);
    if (q) parent.set(dev.id, q);
  }
  // A PC that hangs off a phone sits under that phone, even if it is also cabled elsewhere.
  for (const dev of scope.values()) {
    if (TIER[dev.kind] < 6) continue;
    const phone = [...nbr.get(dev.id)!].map((n) => scope.get(n)!).find((n) => n.kind === 'phone' && parent.get(n.id) !== dev.id);
    if (phone) parent.set(dev.id, phone.id);
  }
  const kids = new Map<string, Device[]>();
  for (const [id, p] of parent) if (p) kids.set(p, [...(kids.get(p) ?? []), scope.get(id)!]);

  /** A root's block with its co-roots spread across the top row, evenly over the children below. */
  const placeRoot = (id: string): Block => {
    const b = place(id), co = coRoots.get(id);
    if (!co?.length) return b;
    const row = [scope.get(id)!, ...sortKids([...co])];
    const below = [...b.at].filter(([k]) => k !== id).map(([, p]) => p.x);
    const lo = below.length ? Math.min(...below) : 0, hi = below.length ? Math.max(...below) : 0;
    const step = Math.max(1, (hi - lo) / row.length), mid = (lo + hi) / 2;
    const at = new Map(b.at);
    row.forEach((r, i) => at.set(r.id, { x: mid + (i - (row.length - 1) / 2) * step, y: 0 }));
    const xs = [...at.values()].map((p) => p.x), min = Math.min(...xs);
    for (const [k, p] of at) at.set(k, { x: p.x - min, y: p.y });
    return { w: Math.max(...xs) - min + 1, h: b.h, at };
  };

  const place = (id: string): Block => {
    // Children in the same zone sit together, zone by zone, with a little extra room between zones.
    const sorted = sortKids(kids.get(id) ?? []);
    const zkeys = [...new Set(sorted.map((c) => zoneOf.get(c.id) ?? ''))];
    const cs = zkeys.flatMap((k) => sorted.filter((c) => (zoneOf.get(c.id) ?? '') === k)).map((c) => ({ c, b: place(c.id) }));
    const at = new Map<string, Pos>();
    if (!cs.length) { at.set(id, { x: 0, y: 0 }); return { w: 1, h: 1, at }; }
    const put = (b: Block, ox: number, oy: number) => { for (const [k, p] of b.at) at.set(k, { x: p.x + ox, y: p.y + oy }); };
    // Many small leaves (PCs, phones with their PC) wrap into rows instead of one endless line.
    if (cs.length >= 3 && cs.every(({ b }) => b.w === 1)) return fan(id, cs);
    // A wide fan drops a little lower so its cables arrive from above, not sideways through the row.
    const total = cs.reduce((n, { b }) => n + b.w, 0);
    // A phone leaves extra room above its PC for the phone's label and the cable's port tags.
    const gap = (scope.get(id)?.kind === 'phone' ? 1.2 : 1) + Math.max(0, (total - 4) * 0.12);
    let x = 0, h = 0;
    const centers: number[] = [];
    cs.forEach(({ c, b }, i) => {
      if (i && (zoneOf.get(c.id) ?? '') !== (zoneOf.get(cs[i - 1].c.id) ?? '')) x += 0.9;
      put(b, x, gap); centers.push(b.at.get(c.id)!.x + x); x += b.w; h = Math.max(h, b.h);
    });
    at.set(id, { x: (centers[0] + centers[centers.length - 1]) / 2, y: 0 });
    return { w: x, h: h + gap, at };
  };

  /** The port a child plugs into on its parent, for ordering a fan the way the closet reads. */
  const portOn = (hub: string, child: string) => {
    const l = d.links.find((x) => (x.a === hub && x.b === child) || (x.b === hub && x.a === child));
    return l ? (l.a === hub ? l.aPort : l.bPort) : '';
  };

  /**
   * End devices under a switch as a compact cluster, in switch-port order left to right (Gi1/0/1 first),
   * so the drawing reads like the patch panel. Single devices zig-zag so neighbours' labels don't collide;
   * phone-and-PC columns stand straight. Past ROW (16) columns, a second band.
   */
  function fan(id: string, cs: { c: Device; b: Block }[]): Block {
    const STEP = 0.75, ROW = 16;
    // Devices in different zones (front office, back office) stay in their own groups, zones in switch-port order.
    const zkey = (c: Device) => zoneOf.get(c.id) ?? '';
    const firstPort = (k: string) => cs.filter(({ c }) => zkey(c) === k).map(({ c }) => portOn(id, c.id)).filter(Boolean).sort(natural)[0] ?? '~';
    const zorder = [...new Set(cs.map(({ c }) => zkey(c)))].sort((a, b) => natural(firstPort(a), firstPort(b)));
    const ordered = [...cs].sort((p, q) => {
      const z = zorder.indexOf(zkey(p.c)) - zorder.indexOf(zkey(q.c));
      if (z) return z;
      const a = portOn(id, p.c.id), b = portOn(id, q.c.id);
      if (a && b) return natural(a, b);
      if (a || b) return a ? -1 : 1;
      return ORDER.indexOf(p.c.kind) - ORDER.indexOf(q.c.kind) || natural(p.c.hostname, q.c.hostname);
    });
    const raw = new Map<string, Pos>();
    const put = (b: Block, x: number, y: number) => { for (const [k, p] of b.at) raw.set(k, { x: p.x + x, y: p.y + y }); };
    const bandH = Math.max(...ordered.map(({ b }) => b.h)) + 0.6;
    // Column x within each band, with a zone's worth of room wherever the zone changes, centered on the first band.
    const colX: number[] = [];
    ordered.forEach(({ c }, k) => {
      const col = k % ROW;
      colX.push(col ? colX[k - 1] + STEP + (zkey(c) !== zkey(ordered[k - 1].c) ? 0.9 + STEP : 0) : 0);
    });
    const first = colX.slice(0, ROW), mid = (first[0] + first[first.length - 1]) / 2;
    colX.forEach((v, i) => (colX[i] = v - mid));
    ordered.forEach(({ b }, k) => {
      const col = k % ROW, band = Math.floor(k / ROW);
      const x = colX[k];
      // Singles alternate high and low; a phone column stays on the top line.
      const y = 1 + band * bandH + (b.h === 1 ? (col % 2) * 0.42 : 0);
      put(b, x, y);
    });
    const xs = [...raw.values()].map((p) => p.x);
    const minX = Math.min(0, ...xs), maxX = Math.max(0, ...xs);
    const at = new Map<string, Pos>([[id, { x: -minX, y: 0 }]]);
    for (const [k, p] of raw) at.set(k, { x: p.x - minX, y: p.y });
    const h = Math.max(...[...raw.values()].map((p) => p.y)) + 1;
    return { w: maxX - minX + 1, h, at };
  }

  // Groups side by side with a gap of one slot.
  const grid = new Map<string, Pos>();
  let ox = 0;
  roots.forEach((r, i) => {
    if (i && (zoneOf.get(r.id) ?? '') !== (zoneOf.get(roots[i - 1].id) ?? '')) ox += 0.9;
    const b = placeRoot(r.id);
    for (const [k, p] of b.at) grid.set(k, { x: p.x + ox, y: p.y });
    ox += b.w + 1;
  });

  const across = 154, down = 132;
  const raw = new Map<string, Pos>();
  for (const [k, p] of grid) raw.set(k, { x: p.x * across, y: p.y * down });

  return { raw, roots };
}