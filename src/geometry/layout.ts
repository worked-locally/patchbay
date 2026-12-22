import { ICONS } from '../model/icons';
import { CABLES, isVirtual, KINDS, SPEEDS } from '../model/catalog';
import { PALETTES, type Palette } from '../model/theme';
import type { Device, Diagram, Lens, Link } from '../model/types';
import { effectiveBundles } from './bundles';
import { linkRoute } from './cable';
import { TIER } from './arrange';
import { Grid } from './grid';
import { along, ICON, pathLength, labelSize, overlap, route, slotBox, SLOTS, type Box, type Pt } from './route';
import { ZONE_HEAD } from '../model/items';
import { connectable } from '../model/connectors';
import { arrows, deviceEnd, itemEnd, rectEnd, type End } from './connectors';
import { overlayColor, overlayOf, TUNNELS } from '../model/tunnels';

export interface Stop { offset: number; color: string; opacity: number }

export interface LinkView {
  id: string;
  d: string;
  pts: Pt[];
  width: number;
  stops: Stop[];
  g: { x1: number; y1: number; x2: number; y2: number };
  casing?: { color: string; width: number };
  handles: [Pt, Pt];
  /** Faded while Records highlights a VLAN this link doesn't carry. */
  dim?: boolean;
  /** Member of a fanned-out loom: clicking it folds the loom back. */
  foldOf?: string;
  /** A VM's vNIC link: drawn dashed in both lenses. */
  virtual?: boolean;
  /** A tunnel: a hollow tube outline instead of a cable. Ghosted in Physical, where it isn't a real cable. */
  tube?: { outline: string; ghost: boolean };
}

/** The tunnel type written along a tube, turned to stay upright. */
export interface TubeLabel { id: string; x: number; y: number; angle: number; text: string; color: string; dim?: boolean; sub?: string; ip?: boolean; size?: number }

const TUBE_W = 13;
/** The width all the tunnels between one pair share: about an icon. */
const FAN = 45;
/** Outline of a straight tube with round ends. */
function tubeOutline(a: Pt, b: Pt, w: number): string {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, r = w / 2;
  const nx = (-(b.y - a.y) / len) * r, ny = ((b.x - a.x) / len) * r;
  const p = (q: Pt, s: number) => `${+(q.x + nx * s).toFixed(2)} ${+(q.y + ny * s).toFixed(2)}`;
  return `M${p(a, 1)}L${p(b, 1)}A${r} ${r} 0 0 0 ${p(b, -1)}L${p(a, -1)}A${r} ${r} 0 0 0 ${p(a, 1)}Z`;
}

/** The shared trunk of a loom, from its hub to the split point. */
export interface TrunkView {
  id: string;
  d: string;
  pts: Pt[];
  width: number;
  stops: Stop[];
  g: { x1: number; y1: number; x2: number; y2: number };
  dim?: boolean;
}

/** End devices folded into a loom: drawn as one stacked card. */
export interface StackView {
  id: string; // the loom's id
  x: number;
  y: number;
  /** Cables in the loom. */
  n: number;
  /** Every device hidden in the stack, including PCs riding behind phones. */
  members: string[];
  /** Most common kind, drawn on the front card. */
  kind: Device['kind'];
  title: string;
  sub: string;
  dim?: boolean;
}

const PLURAL: Partial<Record<Device['kind'], [string, string]>> = {
  endpoint: ['PC', 'PCs'], phone: ['phone', 'phones'], printer: ['printer', 'printers'], camera: ['camera', 'cameras'],
  ap: ['AP', 'APs'], server: ['server', 'servers'], vmwin: ['Windows VM', 'Windows VMs'], vmlinux: ['Linux VM', 'Linux VMs'],
};
const kindName = (k: Device['kind'], n: number) => (PLURAL[k] ? PLURAL[k]![n === 1 ? 0 : 1] : `${ICONS[k].label}${n === 1 ? '' : 's'}`);

export interface TagView { x: number; y: number; w: number; text: string; link?: string }

export interface LabelView {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  align: 'start' | 'middle' | 'end';
  name: string;
  ip: string;
  /** Second line under the name: the IP, "DHCP" or "IP required". */
  ipText: string;
  warn: boolean;
}

export interface LayoutOptions {
  lens: Lens;
  palette: Palette;
  selectedLink?: string | null;
  /** More links to show port names on: everything cabled to a traced device. */
  traced?: Set<string>;
  /** A label being dragged: offset of its top-left corner from the icon center. */
  dragLabel?: { id: string; dx: number; dy: number } | null;
  /** Screen-fixed panels in world coordinates that labels should avoid. */
  avoid?: Box[];
  /** Looms fanned out in the Physical lens. */
  expanded?: string[];
  highlightVlan?: number | null;
  /** Devices folded into a collapsed zone: hidden, and their outside cables end at the zone's strip. */
  folds?: Map<string, { x: number; y: number; zone: string }>;
  /** While dragging a big page: labels keep these spots (from their device) and tags skip the collision search. */
  quick?: Map<string, { dx: number; dy: number; align: LabelView['align'] }>;
}

export function linkColors(l: Link, devices: Map<string, Device>, d: Diagram, lens: Lens, P: Palette): string[] {
  if (l.color) return [l.color];
  if (l.tunnel) return [P.vlanShift(overlayColor(overlayOf(d, l)))];
  if (lens === 'physical') return [isVirtual(l, devices) ? P.virtual : P.cable[l.cable]];
  const wan = devices.get(l.a)?.kind === 'cloud' || devices.get(l.b)?.kind === 'cloud';
  if (wan) return [P.wan];
  if (l.mode === 'routed') return [P.routed];
  const ids = l.mode === 'access' && l.voiceVlan ? [...l.vlans.slice(0, 1), l.voiceVlan] : l.vlans;
  const cols = ids.map((v) => d.vlans.find((x) => x.id === v)?.color).filter(Boolean) as string[];
  return cols.length ? cols.map(P.vlanShift) : [P.muted];
}

export function tagText(l: Link, end: 'a' | 'b', lens: Lens): string {
  if (lens === 'logical' && l.mode === 'routed') {
    const ip = end === 'a' ? l.aIp : l.bIp;
    if (ip) return ip;
  }
  return end === 'a' ? l.aPort : l.bPort;
}

/** A fixed set of boxes to keep clear of, searched through a grid. */
interface Boxes { cost: (b: Box, weight: number) => number; hits: (b: Box) => boolean }
const NONE: Boxes = { cost: () => 0, hits: () => false };
function boxes(list: Box[]): Boxes {
  const g = new Grid();
  list.forEach((b, i) => g.set(i, b));
  return {
    cost: (b, weight) => g.near(b).reduce((n, i) => n + overlap(b, list[i]) * weight, 0),
    hits: (b) => g.near(b).some((i) => overlap(b, list[i]) > 0),
  };
}

export function layout(d: Diagram, o: LayoutOptions) {
  const P = o.palette;
  const devices = new Map(d.devices.map((x) => [x.id, x]));
  const links: LinkView[] = [];
  const samples: Pt[][] = [];
  // `pref`: preferred distances, tried before the usual ones (a bus drop keeps its tags on the drop).
  const tagReqs: { pts: Pt[]; end: boolean; text: string; pref?: number[]; max?: number; link?: string; upper?: boolean }[] = [];
  /** Logical: a clicked cable's two port tags placed together as a stacked pair. */
  const pairReqs: { centers: Pt[]; texts: [string, string]; link?: string }[] = [];

  const stopsFor = (cols: string[], fade: number): Stop[] => cols.length > 1
    ? cols.map((c, i) => ({ offset: i / (cols.length - 1), color: c, opacity: 1 }))
    : [{ offset: 0, color: cols[0], opacity: 1 }, { offset: 1, color: cols[0], opacity: fade }];
  const carries = (l: Link) => o.highlightVlan == null || (l.mode !== 'routed' && (l.vlans.includes(o.highlightVlan) || l.voiceVlan === o.highlightVlan));

  // Looms: the cables and their end devices fold into one stacked card. Logical always shows the stack;
  // Physical fans a loom out when it is clicked.
  const inLoom = new Set<string>();
  const trunks: TrunkView[] = [];
  const stacks: StackView[] = [];
  const hidden = new Map<string, string>(); // device -> loom id
  const linkById = new Map(d.links.map((l) => [l.id, l]));
  const folded = new Map<string, string>();
  const folds = o.folds ?? new Map();
  for (const id of folds.keys()) hidden.set(id, 'zone:' + folds.get(id)!.zone);
  /** Cables into a collapsed zone already drawn, so several from one device merge into one. */
  const zoneLinks = new Set<string>();
  const bundles = effectiveBundles(d);
  /** Who each device is cabled to (only needed to find loom riders). */
  const peers = new Map<string, string[]>();
  if (bundles.length) for (const l of d.links) {
    for (const [me, other] of [[l.a, l.b], [l.b, l.a]]) { const list = peers.get(me); if (list) list.push(other); else peers.set(me, [other]); }
  }
  for (const b of bundles) {
    if (folds.has(b.hub)) continue;
    const H = devices.get(b.hub);
    const members = b.links.map((x) => linkById.get(x)).filter(Boolean) as Link[];
    if (!H || members.length < 2) continue;
    if (o.lens === 'physical' && o.expanded?.includes(b.id)) { members.forEach((l) => folded.set(l.id, b.id)); continue; }
    const far = members.map((l) => devices.get(l.a === b.hub ? l.b : l.a)!).filter((x) => x && !hidden.has(x.id));
    if (far.length < 2) continue;
    const farIds = new Set(far.map((x) => x.id));
    // Riders: devices that only connect to the stacked ones (a PC behind a phone).
    const riders = d.devices.filter((x) => {
      if (farIds.has(x.id) || x.id === b.hub || hidden.has(x.id)) return false;
      const ls = peers.get(x.id);
      return !!ls && ls.every((id) => farIds.has(id));
    });
    const all = [...far, ...riders];
    all.forEach((x) => hidden.set(x.id, b.id));
    members.forEach((l) => inLoom.add(l.id));
    const cx = far.reduce((t, e) => t + e.x, 0) / far.length, cy = far.reduce((t, e) => t + e.y, 0) / far.length;
    const stack = { x: cx, y: cy };
    const r = route(H, stack, 'curved');
    samples.push(r.pts);
    const cols = [...new Set(members.flatMap((l) => linkColors(l, devices, d, o.lens, P)))];
    const width = Math.min(14, 3 + members.length * 1.4);
    const dim = !members.some(carries);
    trunks.push({
      id: b.id, d: r.d, pts: r.pts, width, stops: stopsFor(cols, 1),
      g: { x1: H.x, y1: H.y, x2: stack.x === H.x && stack.y === H.y ? H.x + 1 : stack.x, y2: stack.y },
      dim,
    });
    const count = new Map<Device['kind'], number>();
    all.forEach((x) => count.set(x.kind, (count.get(x.kind) ?? 0) + 1));
    const kinds = [...count.entries()].sort((x, y) => y[1] - x[1]);
    const title = kinds.length === 1 ? `${all.length} ${kindName(kinds[0][0], all.length)}` : `${all.length} devices`;
    const sub = kinds.length === 1 ? `${members.length} cables` : kinds.map(([k, n]) => `${n} ${kindName(k, n)}`).join(' · ');
    stacks.push({ id: b.id, ...stack, n: members.length, members: all.map((x) => x.id), kind: kinds[0][0], title, sub, dim });
  }

  // Tunnels: straight tubes under the cables. Two overlays between the same pair run side by side.
  const pair = (l: Link) => [l.a, l.b].sort().join('|');
  const lanes = new Map<string, Link[]>();
  for (const l of d.links) if (l.tunnel) { const k = pair(l); lanes.set(k, [...(lanes.get(k) ?? []), l]); }
  const cabled = new Set(d.links.filter((l) => !l.tunnel).map(pair));
  const tubes: { l: Link; pts: Pt[] }[] = [];
  const ends = new Set(d.links.filter((l) => l.tunnel).flatMap((l) => [l.a, l.b]));
  let past = 0;
  /** Does a straight tube run right through another site (three in a row)? */
  const passes = (l: Link, a: Pt, b: Pt) => d.devices.some((x) => {
    if (x.id === l.a || x.id === l.b || !ends.has(x.id) || folds.has(x.id)) return false;
    const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1, t = ((x.x - a.x) * (b.x - a.x) + (x.y - a.y) * (b.y - a.y)) / L2;
    return t > 0 && t < 1 && Math.hypot(a.x + (b.x - a.x) * t - x.x, a.y + (b.y - a.y) * t - x.y) < 8;
  });
  for (const group of lanes.values()) group.forEach((l, i) => {
    const a = devices.get(l.a), b = devices.get(l.b);
    if (!a || !b) return;
    const fa = folds.get(l.a), fb = folds.get(l.b);
    if (fa && fb && fa.zone === fb.zone) return;
    if (fa || fb) {
      const key = `${l.tunnel}:` + [fa ? 'z:' + fa.zone : l.a, fb ? 'z:' + fb.zone : l.b].sort().join('|');
      if (zoneLinks.has(key)) return;
      zoneLinks.add(key);
    }
    let p: Pt = fa ?? a, q: Pt = fb ?? b;
    // The lane offset is measured from one fixed direction, so a tunnel drawn the other way round still gets its own lane.
    const [u, v] = l.a < l.b ? [p, q] : [q, p];
    const len = Math.hypot(v.x - u.x, v.y - u.y) || 1, n = group.length;
    // Many tunnels between one pair slim down so the outer ones still reach the icons.
    const tw = Math.min(TUBE_W, FAN / n - 2), gap = tw < TUBE_W ? 2 : 5;
    let off: number;
    // A pair that is also cabled keeps the middle free for the cable; tunnels go either side of it.
    if (cabled.has(pair(l))) off = (i % 2 ? -1 : 1) * (tw / 2 + 5 + Math.floor(i / 2) * (tw + gap));
    else off = (i - (n - 1) / 2) * (tw + gap);
    // One that would hide behind the tubes to a site in between slides over, so it still reads as its own tunnel.
    if (n === 1 && passes(l, u, v)) off += past++ % 2 ? 15 : -15;
    const ox = (-(v.y - u.y) / len) * off, oy = ((v.x - u.x) / len) * off;
    p = { x: p.x + ox, y: p.y + oy }; q = { x: q.x + ox, y: q.y + oy };
    const r = route(p, q, 'straight');
    samples.push(r.pts);
    tubes.push({ l, pts: r.pts });
    links.push({
      id: l.id, d: r.d, pts: r.pts, width: tw, stops: stopsFor(linkColors(l, devices, d, o.lens, P), 1),
      g: { x1: p.x, y1: p.y, x2: q.x === p.x && q.y === p.y ? p.x + 1 : q.x, y2: q.y },
      handles: [along(r.pts, 26), along(r.pts, 26, true)], dim: !carries(l),
      tube: { outline: tubeOutline(p, q, tw), ghost: o.lens === 'physical' },
    });
  });

  // Cables between the same two devices in the same style draw on one line, so in Physical they share
  // one tag per end that lists every port, in the same order at both ends.
  const twins = new Map<string, { link: string; upper: string; lower: string; emit: (upper: string, lower: string) => void }[]>();
  for (const l of d.links) {
    const a = devices.get(l.a), b = devices.get(l.b);
    if (!a || !b) continue;
    if (inLoom.has(l.id) || l.tunnel) continue;
    const fa = folds.get(l.a), fb = folds.get(l.b);
    if (fa || fb) {
      // A cable into a collapsed zone ends at its strip; one per outside device (or zone pair); none inside.
      if (fa && fb && fa.zone === fb.zone) continue;
      const pa = fa ?? (hidden.has(l.a) ? stacks.find((x) => x.id === hidden.get(l.a)) : a), pb = fb ?? (hidden.has(l.b) ? stacks.find((x) => x.id === hidden.get(l.b)) : b);
      if (!pa || !pb) continue;
      const key = [fa ? 'z:' + fa.zone : l.a, fb ? 'z:' + fb.zone : l.b].sort().join('|');
      if (zoneLinks.has(key)) continue;
      zoneLinks.add(key);
      const style = linkRoute(d.cableStyle, l, a.kind, b.kind);
      const r = route(pa, pb, style === 'orth' ? 'orth' : style);
      samples.push(r.pts);
      const cols = linkColors(l, devices, d, o.lens, P);
      links.push({
        id: l.id, d: r.d, pts: r.pts, width: SPEEDS[l.speed].width, stops: stopsFor(cols, 1),
        g: { x1: pa.x, y1: pa.y, x2: pb.x === pa.x && pb.y === pa.y ? pa.x + 1 : pb.x, y2: pb.y },
        handles: [along(r.pts, 26), along(r.pts, 26, true)], dim: !carries(l),
      });
      continue;
    }
    const ha = hidden.get(l.a), hb = hidden.get(l.b);
    if (ha && hb) continue; // inside a stack
    // A link to a device inside a stack attaches to the stack.
    const st = (id: string) => stacks.find((x) => x.id === id)!;
    const start = ha ? st(ha) : a;
    const far = hb ? st(hb) : b;
    const style = linkRoute(d.cableStyle, l, a.kind, b.kind);
    const r = route(start, far, style);
    samples.push(r.pts);
    const cols = linkColors(l, devices, d, o.lens, P);
    const fade = o.lens === 'logical' && cols.length === 1 && !l.color ? 0.55 : 1;
    const width = SPEEDS[l.speed].width;
    const virtual = isVirtual(l, devices);
    links.push({
      id: l.id, d: r.d, pts: r.pts, width, stops: stopsFor(cols, fade),
      g: { x1: start.x, y1: start.y, x2: far.x === start.x && far.y === start.y ? start.x + 1 : far.x, y2: far.y },
      casing: o.lens === 'physical' && CABLES[l.cable].fiber && !l.color && !virtual ? { color: P.casing[l.cable], width: width + 2 } : undefined,
      virtual,
      handles: [along(r.pts, 26), along(r.pts, 26, true)],
      dim: !carries(l),
      foldOf: folded.get(l.id),
    });
    if (o.lens === 'physical' || o.selectedLink === l.id || o.traced?.has(l.id)) {
      const dy = far.y - start.y, lowerIsB = dy > 0;
      const upperText = tagText(l, lowerIsB ? 'a' : 'b', o.lens), lowerText = tagText(l, lowerIsB ? 'b' : 'a', o.lens);
      // A bus drop: the vertical run from the shared bus down into the lower device.
      const bus = style === 'orth' && Math.abs(dy) >= 96 && Math.abs(dy) - 48 - ICON / 2 >= 46;
      if (o.lens === 'logical') {
        // Logical shows the clicked cable's two ports side by side as one pair (upper device's port on top):
        // on the drop for a bus cable, mid-cable otherwise.
        const len = pathLength(r.pts);
        const centers = bus
          ? [along(r.pts, Math.max(ICON / 2 + 24, Math.min(Math.abs(dy) - 48 - 24, ICON / 2 + 50)), lowerIsB)]
          : [0.5, 0.42, 0.58, 0.34, 0.66].map((f) => along(r.pts, len * f));
        pairReqs.push({ centers, texts: [upperText, lowerText], link: l.id });
      } else {
        // Physical: each port tag sits by the device that owns the port.
        const emit = (up: string, down: string) => {
          const ownEnd = (text: string, isUpper: boolean, pref?: number[]) =>
            tagReqs.push({ pts: r.pts, end: isUpper ? !lowerIsB : lowerIsB, text, pref, link: l.id, upper: isUpper });
          if (bus) {
            // Switch port at the top of the drop (just under the bus), the device's port just above the device.
            const top = Math.max(ICON / 2 + 36, Math.abs(dy) - 48 - 14);
            // Both stay on the drop: past it a tag would read as someone else's.
            const drop = Math.abs(dy) - 48;
            tagReqs.push({ pts: r.pts, end: lowerIsB, text: up, pref: [top], max: drop, link: l.id });
            tagReqs.push({ pts: r.pts, end: lowerIsB, text: down, pref: [ICON / 2 + 12], max: drop, link: l.id });
          } else {
            ownEnd(up, true, [ICON / 2 + 12]);
            ownEnd(down, false, [ICON / 2 + 12]);
          }
        };
        const key = `${[l.a, l.b].sort().join('|')}|${style}`;
        const list = twins.get(key);
        const mine = { link: l.id, upper: upperText, lower: lowerText, emit };
        if (list) list.push(mine); else twins.set(key, [mine]);
      }
    }
  }

  // One collision pass: port tags slide along their link until clear, then labels take the cleanest side.
  const icons = [
    ...d.devices.filter((x) => !hidden.has(x.id)).map((x) => ({ id: x.id, x: x.x - ICON / 2, y: x.y - ICON / 2, w: ICON, h: ICON })),
    ...stacks.map((x) => ({ id: x.id, x: x.x - ICON / 2 - 4, y: x.y - ICON / 2 - 8, w: ICON + 12, h: ICON + 12 })),
  ];
  const fixed = o.avoid ?? [];
  const iconGrid = new Grid();
  icons.forEach((ic, i) => iconGrid.set(i, ic));
  const tags: TagView[] = [];
  const tagBoxes: Box[] = [];
  const tagGrid = new Grid();
  const putTag = (i: number, b: Box) => { tagBoxes[i] = b; tagGrid.set(i, b); };
  const addTag = (b: Box) => putTag(tagBoxes.length, b);
  const GONE = { x: -1e9, y: -1e9, w: 0, h: 0 };
  // Tags never sit on each other: overlap with another tag costs far more than any other spot.
  const tagCost = (bx: Box) => {
    let sc = 0;
    for (const i of iconGrid.near(bx)) sc += overlap(bx, icons[i]) * 2;
    for (const i of tagGrid.near(bx)) sc += overlap(bx, tagBoxes[i]) * 60;
    for (const f of fixed) sc += overlap(bx, f) * 2;
    return sc;
  };
  const tagW = (text: string) => text.length * 6.1 + 18, TH = 20;
  /** Best spot for a port tag along its cable; `extra` boxes (labels, zone strips) cost a lot to sit on. */
  const placeTag = (r: (typeof tagReqs)[number], extra: Boxes = NONE, wide: 0 | 1 | 2 = 0): Box => {
    const w = tagW(r.text), h = TH;
    if (o.quick) { const q = along(r.pts, r.pref?.[0] ?? 40, r.end); return { x: q.x - w / 2, y: q.y - h / 2, w, h }; }
    const len = pathLength(r.pts), reach = Math.max(60, len * 0.45);
    let best: Box | null = null, bestScore = Infinity;
    const near = [...(r.pref ?? []), 40, 54, 70, 86, 102, 118, 140, 165, 190].filter((x, i) => i < (r.pref?.length ?? 0) || x <= reach);
    const tryAt = (dists: number[], sides: number[], base: number) => dists.forEach((dist, i) => {
      const q = along(r.pts, dist, r.end), q2 = along(r.pts, dist + 3, r.end);
      const tx = q2.x - q.x, ty = q2.y - q.y, tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl, ny = tx / tl;
      // Slide sideways off the cable only when the spots on it are taken.
      const shift = Math.abs(nx) * (w / 2 + 6) + Math.abs(ny) * (h / 2 + 6);
      for (const side of sides) {
        const cx = q.x + nx * shift * side, cy = q.y + ny * shift * side;
        const bx = { x: cx - w / 2, y: cy - h / 2, w, h };
        const sc = base + i * 2 + (side ? 14 + Math.abs(side) * 4 : 0) + tagCost(bx) + extra.cost(bx, 20);
        if (sc < bestScore) { bestScore = sc; best = bx; }
      }
    });
    tryAt(near, [0, 1, -1], 0);
    // Still sitting on another tag (a busy core): look further along the cable and further off it.
    // A tag never leaves its owner's half of the cable or drifts more than one step off it: a crowded tag
    // beats one that points at the wrong device.
    if (best && (tagGrid.near(best).some((i) => overlap(best!, tagBoxes[i]) > 0) || extra.hits(best))) {
      const far: number[] = [];
      for (let x = 30; x <= Math.max(30, wide === 2 ? len * 0.9 : r.max ?? len * 0.45); x += 12) far.push(x);
      tryAt(far, wide === 1 ? [0, 1, -1, 2, -2, 3, -3] : [0, 1, -1], 40);
    }
    return best!;
  };
  const tagOf: { req: (typeof tagReqs)[number]; at: number }[] = [];
  for (const list of twins.values()) {
    const join = (side: 'upper' | 'lower') => list.map((t) => t[side]).filter(Boolean).join(' · ');
    list[0].emit(join('upper'), join('lower'));
  }
  for (const r of tagReqs) {
    if (!r.text) continue;
    const best = placeTag(r);
    addTag(best);
    tagOf.push({ req: r, at: tags.length });
    tags.push({ x: best.x, y: best.y, w: best.w, text: r.text, link: r.link });
  }
  // A cable too short for a tag at each end (phone -> PC, packed): both ports become one stacked pair
  // mid-cable, upper device's port on top, the way Logical shows a clicked cable.
  // Tags of one cable, so only those are compared with each other.
  const sameLink = new Map<string, typeof tagOf>();
  for (const t of tagOf) if (t.req.link) { const list = sameLink.get(t.req.link); if (list) list.push(t); else sameLink.set(t.req.link, [t]); }
  const pairUp = (extra: Boxes = NONE) => {
  for (const A of tagOf) {
    for (const B of A.req.link ? sameLink.get(A.req.link)! : []) {
      if (B.at <= A.at || overlap(tagBoxes[A.at], tagBoxes[B.at]) <= 0) continue;
      const [top, bot] = A.req.upper ? [A, B] : [B, A];
      const pts = A.req.pts, len = pathLength(pts);
      const wt = tagW(top.req.text), wb = tagW(bot.req.text);
      putTag(A.at, GONE); putTag(B.at, GONE);
      let best: Box[] = [], bs = Infinity;
      const side = Math.max(wt, wb) / 2 + 6;
      [0.5, 0.42, 0.58, 0.34, 0.66].forEach((f, k) => {
        const q = along(pts, len * f);
        [0, side, -side].forEach((dx, m) => {
          const c = { x: q.x + dx, y: q.y };
          const bx = [{ x: c.x - wt / 2, y: c.y - TH - 1, w: wt, h: TH }, { x: c.x - wb / 2, y: c.y + 1, w: wb, h: TH }];
          const sc = k * 2 + (m ? 14 : 0) + tagCost(bx[0]) + tagCost(bx[1]) + extra.cost(bx[0], 20) + extra.cost(bx[1], 20);
          if (sc < bs) { bs = sc; best = bx; }
        });
      });
      putTag(top.at, best[0]); putTag(bot.at, best[1]);
      tags[top.at] = { ...tags[top.at], x: best[0].x, y: best[0].y };
      tags[bot.at] = { ...tags[bot.at], x: best[1].x, y: best[1].y };
    }
  }
  for (const r of pairReqs) {
    const [t0, t1] = r.texts;
    if (!t0 && !t1) continue;
    const w0 = t0 ? tagW(t0) : 0, w1 = t1 ? tagW(t1) : 0;
    let best: Box[] = [], bestScore = Infinity;
    r.centers.forEach((c, i) => {
      const boxes = [
        ...(t0 ? [{ x: c.x - w0 / 2, y: c.y - TH - 1, w: w0, h: TH }] : []),
        ...(t1 ? [{ x: c.x - w1 / 2, y: c.y + 1, w: w1, h: TH }] : []),
      ];
      const sc = i * 2 + boxes.reduce((n, bx) => n + tagCost(bx), 0);
      if (sc < bestScore) { bestScore = sc; best = boxes; }
    });
    const texts = [t0, t1].filter(Boolean);
    best.forEach((bx, k) => { addTag(bx); tags.push({ x: bx.x, y: bx.y, w: bx.w, text: texts[k], link: r.link ?? o.selectedLink ?? undefined }); });
  }
  };
  // Annotation arrows: drawn here so device names keep off them.
  const itemById = new Map((d.items ?? []).filter(connectable).map((x) => [x.id, x]));
  const endOf = (id: string): End | null => {
    const it = itemById.get(id);
    if (it) return itemEnd(it);
    const f = folds.get(id);
    if (f) return rectEnd({ x: f.x - 24, y: f.y - ZONE_HEAD / 2, w: 48, h: ZONE_HEAD });
    const st = stacks.find((x) => x.id === hidden.get(id));
    if (st) return deviceEnd(st);
    const dev = devices.get(id);
    return dev ? deviceEnd(dev) : null;
  };
  const arrowViews = arrows((d.connectors ?? []).filter((c) => !(folds.get(c.a) && folds.get(c.a)?.zone === folds.get(c.b)?.zone)), endOf);
  for (const a of arrowViews) samples.push(a.pts);

  // Every sampled cable point in a grid (built once all paths are in).
  const allPts: Pt[] = [], ptsOf: Pt[][] = [];
  let pointGrid: Grid | null = null;
  const points = () => {
    if (pointGrid) return pointGrid;
    const g = (pointGrid = new Grid(64));
    for (const s of samples) for (const q of s) { g.set(allPts.length, { x: q.x, y: q.y, w: 0, h: 0 }); allPts.push(q); ptsOf.push(s); }
    return g;
  };

  // Logical: each tube says what it is, and (unless switched off) its subnet and the IP at each end.
  const tubeLabels: TubeLabel[] = [];
  const withIps = new Set<string>();
  if (o.lens === 'logical') {
    // The last octet, for a tube too short for whole addresses.
    const last = (ip: string) => ip.split('/')[0].match(/\.\d+$/)?.[0] ?? ip;
    const fit = tubes.flatMap(({ l, pts }) => {
      const ov = overlayOf(d, l);
      if (!ov) return [];
      const type = TUNNELS[ov.type].label, len = pathLength(pts);
      const tw = links.find((x) => x.id === l.id)!.width, size = Math.min(8.5, tw - 0.5), k = size / 8.5;
      const show = d.tunnelIps !== false;
      const A = show ? l.aIp ?? '' : '', B = show ? l.bIp ?? '' : '', S = show ? l.subnet ?? '' : '';
      const full = { a: A, b: B, sub: S }, short = { a: last(A), b: last(B), sub: S };
      const charW = 5.15 * k, textW = (x: string) => x.length * charW;
      const need = (t: typeof full) => type.length * 6 * k + (t.sub ? 9.5 * k + textW(t.sub) : 0) + 2 * Math.max(t.a ? textW(t.a) + 12 : 0, t.b ? textW(t.b) + 12 : 0);
      const room = len - ICON - 16;
      const fits = (t: typeof full) => need(t) <= room;
      return [{ l, pts, ov, type, len, tw, size, k, textW, full, short, fits }];
    });
    // One overlay, one style: if any of its tunnels has to shorten its addresses, they all do.
    const shorten = new Set(fit.filter((x) => !x.fits(x.full) && x.fits(x.short)).map((x) => x.ov.id));
    for (const { l, pts, ov, type, len, tw, size, k, textW, full, short, fits } of fit) {
      const none = { a: '', b: '', sub: '' };
      const tries = shorten.has(ov.id) ? [short, { ...full, sub: '' }, { ...short, sub: '' }, none] : [full, short, { ...full, sub: '' }, { ...short, sub: '' }, none];
      const pick = tries.find(fits);
      if (!pick) continue;
      let deg = (Math.atan2(pts[pts.length - 1].y - pts[0].y, pts[pts.length - 1].x - pts[0].x) * 180) / Math.PI;
      if (deg > 90) deg -= 180; else if (deg <= -90) deg += 180;
      const color = linkColors(l, devices, d, o.lens, P)[0], dim = !carries(l), rad = (deg * Math.PI) / 180;
      const boxAt = (c: Pt, w: number): Box => {
        const bw = Math.abs(Math.cos(rad)) * w + Math.abs(Math.sin(rad)) * tw, bh = Math.abs(Math.sin(rad)) * w + Math.abs(Math.cos(rad)) * tw;
        return { x: c.x - bw / 2, y: c.y - bh / 2, w: bw, h: bh };
      };
      // pts run from a to b.
      ([[pick.a, false, 'a'], [pick.b, true, 'b']] as const).forEach(([ip, end, key]) => {
        if (!ip) return;
        const w = textW(ip), c = along(pts, ICON / 2 + 9 + w / 2, end);
        addTag(boxAt(c, w));
        tubeLabels.push({ id: `${l.id}-${key}`, x: c.x, y: c.y, angle: deg, text: ip, color, dim, ip: true, size });
        withIps.add(l.id);
      });
      const w = type.length * 6 * k + (pick.sub ? 9.5 * k + textW(pick.sub) : 0) + 4;
      const side = Math.max(pick.a ? textW(pick.a) + 12 : 0, pick.b ? textW(pick.b) + 12 : 0);
      let best: Pt = along(pts, len / 2), bs = Infinity;
      [0.5, 0.42, 0.58, 0.34, 0.66, 0.27, 0.73].forEach((f, i) => {
        if (i && Math.min(f, 1 - f) * len - w / 2 < ICON / 2 + 4 + side) return;
        const c = along(pts, len * f), bx = boxAt(c, w);
        const sc = i * 4 + tagCost(bx) + points().near(bx).reduce((n, j) => { const q = allPts[j]; return n + (ptsOf[j] !== pts && q.x > bx.x && q.x < bx.x + bx.w && q.y > bx.y && q.y < bx.y + bx.h ? 6 : 0); }, 0);
        if (sc < bs) { bs = sc; best = c; }
      });
      addTag(boxAt(best, w));
      tubeLabels.push({ id: l.id, x: best.x, y: best.y, angle: deg, text: type, sub: pick.sub, color, dim, size });
    }
  }
  // A selected tunnel whose IPs aren't written on it shows them as tags.
  for (const { l, pts } of tubes) {
    if (l.id !== o.selectedLink || withIps.has(l.id)) continue;
    const up = pts[pts.length - 1].y >= pts[0].y, L = pathLength(pts);
    pairReqs.push({ centers: [0.5, 0.4, 0.6, 0.3, 0.7].map((f) => along(pts, L * f)), texts: [tagText(l, up ? 'a' : 'b', o.lens), tagText(l, up ? 'b' : 'a', o.lens)] });
  }
  if (!o.quick) pairUp();

  const labels: LabelView[] = [];
  const placed: Box[] = [];
  const placedGrid = new Grid();
  const place = (b: Box) => { placedGrid.set(placed.length, b); placed.push(b); };
  const score = (bx: Box, id: string) => {
    let c = 0;
    const wide = { x: bx.x - 4, y: bx.y - 4, w: bx.w + 8, h: bx.h + 8 };
    for (const j of points().near(wide)) {
      const q = allPts[j];
      if (q.x > bx.x - 4 && q.x < bx.x + bx.w + 4 && q.y > bx.y - 4 && q.y < bx.y + bx.h + 4) c += 40;
    }
    for (const i of iconGrid.near({ x: bx.x - 6, y: bx.y - 6, w: bx.w + 12, h: bx.h + 12 })) {
      const ic = icons[i];
      if (ic.id !== id) c += overlap(bx, { x: ic.x - 6, y: ic.y - 6, w: ic.w + 12, h: ic.h + 12 }) * 3;
    }
    for (const i of tagGrid.near(bx)) c += overlap(bx, tagBoxes[i]) * 3;
    for (const i of placedGrid.near(bx)) c += overlap(bx, placed[i]) * 4;
    for (const f of fixed) c += overlap(bx, f) * 3;
    return c;
  };
  const stackLabels: (Box & { id: string; align: LabelView['align'] })[] = [];
  for (const sk of stacks) {
    const w = Math.max(sk.title.length * 7.1, sk.sub.length * 6.2, 24) + 6, h = 32;
    let best = slotBox(sk, 'right', w, h), bs = Infinity;
    SLOTS.forEach((sl, i) => {
      const bx = slotBox({ x: sk.x + 4, y: sk.y }, sl, w, h);
      const sc = score(bx, sk.id) + i;
      if (sc < bs) { bs = sc; best = bx; }
    });
    place(best);
    stackLabels.push({ id: sk.id, ...best });
  }
  // Label spots: the four slots, plus "just beside the cable" below and above, for a device that has
  // cables leaving straight up and down (a phone between its switch and its PC).
  const VARIANTS = [...SLOTS, 'bottom-side', 'top-side'] as const;
  const variantBox = (c: Device, i: number, w: number, h: number): Box & { align: LabelView['align'] } => {
    const s = VARIANTS[i];
    if (s === 'bottom-side') return { x: c.x + 7, y: c.y + 32, w, h, align: 'start' };
    if (s === 'top-side') return { x: c.x + 7, y: c.y - 32 - h, w, h, align: 'start' };
    return slotBox(c, s, w, h);
  };
  const upstream = new Map<string, string>();
  for (const l of d.links) {
    const a = devices.get(l.a), b = devices.get(l.b);
    if (!a || !b) continue;
    const [hi, lo] = TIER[a.kind] < TIER[b.kind] ? [a, b] : TIER[b.kind] < TIER[a.kind] ? [b, a] : [null, null];
    if (hi && lo && (!upstream.has(lo.id) || TIER[devices.get(upstream.get(lo.id)!)!.kind] > TIER[hi.kind])) upstream.set(lo.id, hi.id);
  }
  // The switch a device hangs off, looking past a phone for the PC behind it.
  const switchOf = (x: Device) => { let u = upstream.get(x.id); for (let i = 0; u && i < 3 && TIER[devices.get(u)!.kind] >= 5; i++) u = upstream.get(u); return u; };
  const familyOf = (x: Device) => { const u = TIER[x.kind] >= 5 ? switchOf(x) : undefined; return u ? `${x.kind}|${u}` : ''; };
  const family = new Map<string, number>();
  const kin = new Map<string, Device[]>();
  for (const x of d.devices) if (!hidden.has(x.id) && !x.label) { const k = familyOf(x); if (k) { const list = kin.get(k); if (list) list.push(x); else kin.set(k, [x]); } }
  for (const dev of d.devices) {
    if (hidden.has(dev.id)) continue;
    const name = dev.hostname || ICONS[dev.kind].label;
    const { w, h } = labelSize(name, dev.ip);
    let box: Box & { align: LabelView['align'] };
    const kept = o.quick?.get(dev.id);
    if (kept) box = { x: dev.x + kept.dx, y: dev.y + kept.dy, w, h, align: kept.align };
    else if (o.dragLabel && o.dragLabel.id === dev.id) box = { x: dev.x + o.dragLabel.dx, y: dev.y + o.dragLabel.dy, w, h, align: 'start' };
    else if (dev.label && 'slot' in dev.label) box = slotBox(dev, dev.label.slot, w, h);
    else if (dev.label) box = { x: dev.x + dev.label.dx, y: dev.y + dev.label.dy, w, h, align: 'start' };
    else {
      // Siblings of one kind under the same switch share a side, so a tidied fan reads evenly.
      const key = familyOf(dev);
      let v = key ? family.get(key) : undefined;
      if (v === undefined) {
        const members = key ? kin.get(key)! : [dev];
        let bs = Infinity;
        v = 0;
        VARIANTS.forEach((_, i) => {
          let sc = i;
          for (const m of members) { const ms = labelSize(m.hostname || ICONS[m.kind].label, m.ip); sc += score(variantBox(m, i, ms.w, ms.h), m.id); }
          if (sc < bs) { bs = sc; v = i; }
        });
        if (key) family.set(key, v);
      }
      box = variantBox(dev, v, w, h);
    }
    place(box);
    const optional = KINDS[dev.kind].ipOptional;
    const ipText = dev.ip || (optional ? 'DHCP' : 'IP required');
    labels.push({ id: dev.id, ...box, name, ip: dev.ip, ipText, warn: !dev.hostname || (!dev.ip && !optional) });
  }

  // Physical: a port tag that landed on a device's name or on a zone's name strip slides along its cable to a clear spot.
  if (o.lens === 'physical' && !o.quick) {
    const strips: Box[] = (d.items ?? []).filter((z) => z.type === 'zone').map((z) => ({ x: z.x, y: z.y, w: z.w, h: Math.min(ZONE_HEAD, z.h) }));
    const avoid = boxes([...labels.map((l) => ({ x: l.x - 2, y: l.y - 2, w: l.w + 4, h: l.h + 4 })), ...stackLabels, ...strips]);
    for (const t of tagOf) {
      const cur = tagBoxes[t.at];
      if (!avoid.hits(cur)) continue;
      putTag(t.at, GONE);
      const nb = placeTag(t.req, avoid);
      putTag(t.at, nb);
      tags[t.at] = { ...tags[t.at], x: nb.x, y: nb.y };
    }
    // A tag that moved can land on another: that one gets one more go, then squeezed cables pair up again.
    const atTag = new Map(tagOf.map((t) => [t.at, t]));
    for (let pass = 0; pass < 4; pass++) {
      pairUp(avoid);
      let moved = false;
      for (const t of tagOf) {
        const cur = tagBoxes[t.at];
        const hits = (b: Box) => tagGrid.near(b).some((i) => { const u = atTag.get(i); return !!u && u !== t && u.req.link !== t.req.link && overlap(b, tagBoxes[i]) > 0; });
        if (!hits(cur)) continue;
        putTag(t.at, GONE);
        let nb = placeTag(t.req, avoid);
        // Packed (a spine with many drops): one more step out, still on the owner's half, beats two tags on top of each other.
        if (hits(nb)) nb = placeTag(t.req, avoid, 1);
        // Only when a device has more cables piling in than its side can hold (a spine under twenty leaves):
        // anywhere along the cable, still on it, rather than a pile nobody can read.
        if (hits(nb)) nb = placeTag(t.req, avoid, 2);
        putTag(t.at, nb);
        tags[t.at] = { ...tags[t.at], x: nb.x, y: nb.y };
        moved = true;
      }
      if (!moved) break;
    }
  }

  return { links, trunks, stacks, stackLabels, hidden, tags, labels, tubeLabels, arrows: arrowViews };
}

/** Labels and port tags as boxes: what reaches past the devices when fitting a drawing to paper. */
export function labelBoxes(d: Diagram, lens: Lens): Box[] {
  const v = layout(d, { lens, palette: PALETTES.light });
  const arrowBoxes = v.arrows.map((a) => {
    const xs = a.pts.map((p) => p.x), ys = a.pts.map((p) => p.y);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  });
  return [...v.labels, ...v.stackLabels, ...v.tags.map((t) => ({ x: t.x, y: t.y, w: t.w, h: 20 })), ...arrowBoxes];
}
