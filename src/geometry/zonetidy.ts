import type { Diagram, Item } from '../model/types';
import { box, childZones, keepsAspect, lockedSet, parentZone, zoneMap, ZONE_HEAD } from '../model/items';
import { layoutRaw, TIER } from './arrange';

type Pos = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };

/** A laid-out zone (or the whole page): device centers and zone boxes, relative to the block's top-left. */
type Block = { at: Map<string, Pos>; boxes: Map<string, Rect>; w: number; h: number };

/** Room a device takes when it sits next to something else in a row: icon, and its name to the right. */
const FP = { l: 44, r: 110, t: 33, b: 55 };
/** Gaps between neighbours in a row, and between rows. Multiples of the half grid. */
const GAP_X = 44, GAP_Y = 66;
const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/**
 * Zone-first Tidy for a whole page with zones. Each zone is laid out on its own, innermost first: the devices
 * that belong to it get the normal top-down tree, and each zone inside it is one solid box. Those pieces stack
 * in rows by role (whatever feeds the rest on top), side by side in a row, each row slid to sit under its
 * uplinks. Every zone box is sized the way a zone re-fits (its name strip on top), so nothing ever lands on
 * a zone it isn't in, or on a name strip. Devices outside every zone are the page's own top pieces.
 *
 * Locked things stay put: one locked zone or one locked device anchors the page; with more than one, this
 * returns null and the caller falls back to the plain Tidy. Returns new device centers, and new boxes for the
 * zones, shapes and notes that change (under `zones`).
 */
export function zoneTidy(d: Diagram): { devices: Record<string, Pos>; zones: Record<string, Rect> } | null {
  const items = d.items ?? [];
  const zones = items.filter((z) => z.type === 'zone');
  if (!zones.length || d.devices.length < 1) return null;
  const half = d.gridSize / 2;
  const snap = (v: number) => Math.round(v / half) * half;
  const dev = new Map(d.devices.map((x) => [x.id, x]));
  const zoneOf = zoneMap(d);
  const parentOf = new Map(zones.map((z) => [z.id, parentZone(items, z)?.id ?? '']));

  // Anchors: a locked zone (outermost only) or a locked device that isn't inside a locked zone.
  const locked = lockedSet(d);
  const lockedZones = zones.filter((z) => z.locked && !ancestors(z.id).some((a) => items.find((i) => i.id === a)?.locked));
  const lockedDevs = d.devices.filter((x) => x.locked && !lockedZones.some((z) => inZone(x.id, z.id)));
  if (lockedZones.length + lockedDevs.length > 1) return null;

  function ancestors(zid: string): string[] {
    const out: string[] = [];
    for (let p = parentOf.get(zid); p; p = parentOf.get(p)) out.push(p);
    return out;
  }
  function inZone(id: string, zid: string): boolean {
    const z = zoneOf.get(id);
    return !!z && (z === zid || ancestors(z).includes(zid));
  }

  // Role rank, page-wide: WAN head routers (the HQ end of a carrier cloud) rank above the cloud.
  const nbr = new Map(d.devices.map((x) => [x.id, new Set<string>()]));
  for (const l of d.links) if (dev.has(l.a) && dev.has(l.b) && l.a !== l.b) { nbr.get(l.a)!.add(l.b); nbr.get(l.b)!.add(l.a); }
  const head = new Set<string>();
  for (const r of d.devices) {
    if (r.kind !== 'router') continue;
    const ns = [...nbr.get(r.id)!].map((n) => dev.get(n)!);
    if (!ns.length || !ns.every((n) => n.kind === 'cloud')) continue;
    if (ns.some((c) => [...nbr.get(c.id)!].some((m) => m !== r.id && dev.get(m)!.kind === 'router'))) head.add(r.id);
  }
  const rank = (id: string) => (head.has(id) ? -1 : TIER[dev.get(id)!.kind]);

  // Shapes drawn around devices (a "Security edge" box round the firewalls) re-wrap them afterwards.
  // Every other shape and note goes in a column at the right of the zone it sits in (on the page: a row underneath).
  const centerIn = (p: Pos, r: Rect) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  const wraps = new Map<string, string[]>();
  const notesIn = new Map<string, Item[]>();
  for (const it of items) {
    if (it.type === 'zone' || locked.has(it.id)) continue;
    const inside = it.type === 'shape' ? d.devices.filter((x) => centerIn(x, box(it))).map((x) => x.id) : [];
    if (inside.length) { wraps.set(it.id, inside); continue; }
    const z = parentZone(items, it)?.id ?? '';
    notesIn.set(z, [...(notesIn.get(z) ?? []), it]);
  }

  /** Lays out a set of devices as one tree, snapped, with its footprint's top-left at 0,0. */
  const tree = (ids: string[], phantom?: string): Block => {
    const scope = new Map(ids.map((i) => [i, dev.get(i)!]));
    if (phantom) scope.set(phantom, dev.get(phantom)!);
    const at = new Map<string, Pos>();
    if (scope.size === 1) at.set(ids[0], { x: 0, y: 0 });
    else {
      // A device cabled up to something outside this piece starts its tree.
      const first = new Set(ids.filter((i) => [...nbr.get(i)!].some((n) => !scope.has(n) && rank(n) < rank(i))));
      const { raw } = layoutRaw(d, scope, new Set(), zoneOf, true, first);
      for (const [k, p] of raw) if (k !== phantom) at.set(k, { x: snap(p.x), y: snap(p.y) });
    }
    return frame(at, new Map());
  };

  /** Shifts a block so its footprint starts at 0,0; size from devices' footprints and the zone boxes. */
  function frame(at: Map<string, Pos>, boxes: Map<string, Rect>): Block {
    const xs: number[] = [], ys: number[] = [], xe: number[] = [], ye: number[] = [];
    for (const p of at.values()) { xs.push(p.x - FP.l); xe.push(p.x + FP.r); ys.push(p.y - FP.t); ye.push(p.y + FP.b); }
    for (const r of boxes.values()) { xs.push(r.x); xe.push(r.x + r.w); ys.push(r.y); ye.push(r.y + r.h); }
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    return {
      at: new Map([...at].map(([k, p]) => [k, { x: p.x - x0, y: p.y - y0 }])),
      boxes: new Map([...boxes].map(([k, r]) => [k, { ...r, x: r.x - x0, y: r.y - y0 }])),
      w: Math.max(...xe) - x0, h: Math.max(...ye) - y0,
    };
  }

  /** A zone as a block whose own box is exactly its outline (so its block's 0,0 is the zone's top-left). */
  function zoneBlock(z: Item): Block {
    // Locked: everything inside keeps its place; the block is the zone as it stands.
    if (locked.has(z.id)) {
      const at = new Map<string, Pos>(), boxes = new Map<string, Rect>();
      for (const x of d.devices) if (inZone(x.id, z.id)) at.set(x.id, { x: x.x - z.x, y: x.y - z.y });
      for (const c of zones) if (c.id === z.id || ancestors(c.id).includes(z.id)) boxes.set(c.id, { ...box(c), x: c.x - z.x, y: c.y - z.y });
      return { at, boxes, w: z.w, h: z.h };
    }
    const inner = container(z.id);
    // The zone wraps its contents the way it re-fits: name strip and padding over its own devices, a margin round sub-zones.
    const own = d.devices.filter((x) => zoneOf.get(x.id) === z.id).map((x) => inner.at.get(x.id)!);
    const kids = [...childZones(items, z), ...(notesIn.get(z.id) ?? [])].map((c) => inner.boxes.get(c.id)!).filter(Boolean);
    if (!own.length && !kids.length) return { at: new Map(), boxes: new Map([[z.id, { x: 0, y: 0, w: z.w, h: z.h }]]), w: z.w, h: z.h };
    const xs = [...own.map((p) => p.x - 66), ...kids.map((r) => r.x - 22)];
    const xe = [...own.map((p) => p.x + 132), ...kids.map((r) => r.x + r.w + 22)];
    const ys = [...own.map((p) => p.y - 88), ...kids.map((r) => r.y - ZONE_HEAD - 12)];
    const ye = [...own.map((p) => p.y + 66), ...kids.map((r) => r.y + r.h + 22)];
    const x0 = snap(Math.min(...xs)), y0 = snap(Math.min(...ys));
    const w = snap(Math.max(...xe) - x0), h = snap(Math.max(...ye) - y0);
    const at = new Map([...inner.at].map(([k, p]) => [k, { x: p.x - x0, y: p.y - y0 }]));
    const boxes = new Map([...inner.boxes].map(([k, r]) => [k, { ...r, x: r.x - x0, y: r.y - y0 }]));
    boxes.set(z.id, { x: 0, y: 0, w, h });
    return { at, boxes, w, h };
  }

  /** The contents of a zone (or of the page, for ''): its own devices and its sub-zones, tiled in rows. */
  function container(zid: string): Block {
    const own = d.devices.filter((x) => (zoneOf.get(x.id) ?? '') === zid).map((x) => x.id);
    const subs = zid ? childZones(items, items.find((i) => i.id === zid)!) : zones.filter((z) => !parentOf.get(z.id));
    const ownSet = new Set(own);
    // Own devices split into groups cabled together inside this zone.
    const comp = new Map<string, number>();
    const comps: string[][] = [];
    for (const s of own) {
      if (comp.has(s)) continue;
      const c: string[] = [], q = [s];
      comp.set(s, comps.length);
      while (q.length) {
        const id = q.shift()!; c.push(id);
        for (const n of nbr.get(id)!) if (ownSet.has(n) && !comp.has(n)) { comp.set(n, comps.length); q.push(n); }
      }
      comps.push(c);
    }
    // Groups that all hang off the same one device elsewhere (PCs off a closet switch) lay out together
    // under it, so they fan out in port order, the way they would without the zone.
    const upOf = (c: string[]) => {
      const ups = new Set<string>();
      for (const id of c) for (const n of nbr.get(id)!) if (!ownSet.has(n) && rank(n) <= rank(id)) ups.add(n);
      return ups.size === 1 ? [...ups][0] : '';
    };
    const byUp = new Map<string, string[][]>();
    const loose: string[][] = [];
    for (const c of comps) { const u = upOf(c); if (u) byUp.set(u, [...(byUp.get(u) ?? []), c]); else loose.push(c); }
    type Unit = { ids: string[]; block: Block; zone?: Item; minRank: number; ox: number; oy: number; name: string };
    const units: Unit[] = [];
    const devUnit = (ids: string[], block: Block) =>
      units.push({ ids, block, name: ids.map((i) => dev.get(i)!.hostname).sort(natural)[0] ?? '', minRank: Math.min(...ids.map(rank)), ox: Math.min(...ids.map((i) => dev.get(i)!.x)), oy: Math.min(...ids.map((i) => dev.get(i)!.y)) });
    for (const c of loose) devUnit(c, tree(c));
    for (const [u, cs] of byUp) {
      if (cs.length === 1) devUnit(cs[0], tree(cs[0]));
      else devUnit(cs.flat(), tree(cs.flat(), u));
    }
    for (const z of subs) {
      const ids = d.devices.filter((x) => inZone(x.id, z.id)).map((x) => x.id);
      units.push({ ids, block: zoneBlock(z), zone: z, name: z.text?.trim() ?? '', minRank: ids.length ? Math.min(...ids.map(rank)) : 99, ox: z.x, oy: z.y });
    }
    const notes = [...(notesIn.get(zid) ?? [])].sort((p, q) => p.y - q.y || p.x - q.x);
    if (!units.length && !notes.length) return { at: new Map(), boxes: new Map(), w: 0, h: 0 };
    // A fixed order to break ties: by role, the zone's own devices before sub-zones, then where they were.
    units.sort((p, q) => p.minRank - q.minRank || Number(!!p.zone) - Number(!!q.zone) || p.oy - q.oy || p.ox - q.ox);
    const unitOf = new Map<string, number>();
    units.forEach((u, i) => u.ids.forEach((id) => unitOf.set(id, i)));
    // A cable from a device to one further down the roles puts its piece above the other's.
    const below = units.map(() => new Set<number>());
    for (const l of d.links) {
      const a = unitOf.get(l.a), b = unitOf.get(l.b);
      if (a === undefined || b === undefined || a === b) continue;
      const [up, dn] = rank(l.a) < rank(l.b) ? [a, b] : rank(l.b) < rank(l.a) ? [b, a] : a < b ? [a, b] : [b, a];
      if (up < dn) below[up].add(dn);
    }
    const layer = units.map(() => 0);
    for (let i = 0; i < units.length; i++) for (const j of below[i]) layer[j] = Math.max(layer[j], layer[i] + 1);
    const rows: number[][] = [];
    units.forEach((_, i) => (rows[layer[i]] ??= []).push(i));
    const at = new Map<string, Pos>(), boxes = new Map<string, Rect>();
    const place = (i: number, ox: number, oy: number) => {
      const b = units[i].block;
      for (const [k, p] of b.at) at.set(k, { x: p.x + ox, y: p.y + oy });
      for (const [k, r] of b.boxes) boxes.set(k, { ...r, x: r.x + ox, y: r.y + oy });
    };
    // Where a piece wants to sit: under the devices it is cabled up to, already placed above.
    const pull = (i: number) => {
      const xs: number[] = [];
      for (const l of d.links) for (const [me, o] of [[l.a, l.b], [l.b, l.a]])
        if (unitOf.get(me) === i && at.has(o) && unitOf.get(o) !== i) xs.push(at.get(o)!.x);
      return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null;
    };
    /** The first port, on the devices above, that a piece is cabled to: '~' if none. */
    const port = (i: number) => {
      const ps: string[] = [];
      for (const l of d.links) for (const [me, o, op] of [[l.a, l.b, l.bPort], [l.b, l.a, l.aPort]])
        if (unitOf.get(me) === i && at.has(o) && unitOf.get(o) !== i && op) ps.push(op);
      return ps.sort(natural)[0] ?? '~';
    };
    let y = 0;
    for (const row of rows.filter(Boolean)) {
      const want = new Map(row.map((i) => [i, pull(i)]));
      // Under what they cable up to; a tie (offices off one switch), or nothing above in this zone, goes in uplink port order, then by name.
      const key = (i: number) => { const w = want.get(i); return w == null ? null : Math.round(w); };
      row.sort((p, q) => {
        const a = key(p), b = key(q);
        return (a != null && b != null ? a - b : 0) || natural(port(p), port(q)) || natural(units[p].name, units[q].name) || units[p].ox - units[q].ox;
      });
      // Side by side, then the whole row slides to line its cables up under the devices above.
      let x = 0;
      const xs: number[] = [];
      for (const i of row) { xs.push(x); x += units[i].block.w + GAP_X; }
      const offs: number[] = [];
      row.forEach((i, k) => {
        for (const l of d.links) for (const [me, o] of [[l.a, l.b], [l.b, l.a]])
          if (unitOf.get(me) === i && at.has(o) && unitOf.get(o) !== i) offs.push(at.get(o)!.x - (units[i].block.at.get(me)!.x + xs[k]));
      });
      const slide = offs.length ? snap(offs.reduce((s, v) => s + v, 0) / offs.length) : 0;
      row.forEach((i, k) => place(i, xs[k] + slide, y));
      y += Math.max(...row.map((i) => units[i].block.h)) + GAP_Y;
    }
    // Notes and loose shapes: a column on the right, clear of the cables that run up and down.
    if (notes.length && !zid) {
      let nx = at.size || boxes.size ? Math.min(...[...at.values()].map((p) => p.x - FP.l), ...[...boxes.values()].map((r) => r.x)) : 0;
      for (const n of notes) { const b = box(n); boxes.set(n.id, { x: nx, y, w: b.w, h: b.h }); nx += b.w + GAP_X; }
    } else if (notes.length) {
      const left = at.size || boxes.size ? Math.max(...[...at.values()].map((p) => p.x + FP.r), ...[...boxes.values()].map((r) => r.x + r.w)) + GAP_X : 0;
      let ny = at.size || boxes.size ? Math.min(...[...at.values()].map((p) => p.y - FP.t), ...[...boxes.values()].map((r) => r.y)) : 0;
      for (const n of notes) { const b = box(n); boxes.set(n.id, { x: left, y: ny, w: b.w, h: b.h }); ny += b.h + GAP_X / 2; }
    }
    return frame(at, boxes);
  }

  const page = container('');
  // Anchor: the locked zone or device stays where it is; else the top device stays put.
  let dx: number, dy: number;
  if (lockedZones.length) { const z = lockedZones[0], b = page.boxes.get(z.id)!; dx = z.x - b.x; dy = z.y - b.y; }
  else {
    const a = lockedDevs[0] ?? [...d.devices].sort((p, q) => rank(p.id) - rank(q.id) || p.y - q.y || p.x - q.x)[0];
    const p = page.at.get(a.id)!;
    dx = a.x - p.x; dy = a.y - p.y;
  }
  dx = snap(dx); dy = snap(dy);
  const devices: Record<string, Pos> = {};
  for (const [k, p] of page.at) {
    const o = dev.get(k)!;
    if (locked.has(k)) continue;
    const np = { x: p.x + dx, y: p.y + dy };
    if (np.x !== o.x || np.y !== o.y) devices[k] = np;
  }
  const out: Record<string, Rect> = {};
  for (const z of items) {
    const b = page.boxes.get(z.id);
    if (!b || locked.has(z.id)) continue;
    const r = { x: b.x + dx, y: b.y + dy, w: b.w, h: b.h };
    if (r.x !== z.x || r.y !== z.y || r.w !== z.w || r.h !== z.h) out[z.id] = r;
  }
  for (const [sid, ids] of wraps) {
    const s = items.find((i) => i.id === sid)!;
    const old = ids.map((i) => dev.get(i)!), now = ids.map((i) => devices[i] ?? dev.get(i)!);
    const l = Math.min(...old.map((p) => p.x)) - s.x, t = Math.min(...old.map((p) => p.y)) - s.y;
    const r = s.x + s.w - Math.max(...old.map((p) => p.x)), btm = s.y + s.h - Math.max(...old.map((p) => p.y));
    const x = Math.min(...now.map((p) => p.x)) - l, y = Math.min(...now.map((p) => p.y)) - t;
    const nb = { x, y, w: Math.max(...now.map((p) => p.x)) + r - x, h: Math.max(...now.map((p) => p.y)) + btm - y };
    if (keepsAspect(s)) { const m = Math.max(nb.w, nb.h); nb.x -= (m - nb.w) / 2; nb.y -= (m - nb.h) / 2; nb.w = nb.h = m; }
    if (nb.x !== s.x || nb.y !== s.y || nb.w !== s.w || nb.h !== s.h) out[sid] = nb;
  }
  return { devices, zones: out };
}

