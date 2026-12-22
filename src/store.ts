import { create } from 'zustand';
import { DEFAULT_VLANS, EMPTY_CIRCUIT, END_USER, freePorts, KINDS, suggestMode } from './model/catalog';
import type { Bundle, Connector, Device, DeviceKind, Diagram, Item, LabelPlacement, Lens, Link, Overlay, ProjectFile, Selection, ShapeKind, Theme, Tool, TunnelTopo, TunnelType, Vlan } from './model/types';
import { fitPaper, type Paper } from './model/paper';
import { fitMedia } from './model/media';
import { addTunnels, canTunnel, cleanOverlays, guessHub, nearestCloud, overlayLinks, overlayName, overlaySites, TUNNELS, tunnelIf, tunnelPairs } from './model/tunnels';
import { labelBoxes } from './geometry/layout';
import { box, collapseTargets, devRect, keepsAspect, lockedSet, MIN_H, MIN_W, settle, withContents } from './model/items';
import { connectable, liveConnectors } from './model/connectors';
import { DEFAULT_AUTO, pageDiagram, projectOf } from './io/file';
import { effectiveBundles, loomHub, loomsTouching, sideBundles } from './geometry/bundles';

export const newId = (p: string) => p + '_' + Math.random().toString(36).slice(2, 9);

/** The zones, shapes and notes in a selection. */
export const selItems = (s: Selection): string[] => (s?.type === 'devices' ? s.items ?? [] : []);
/** A devices-and-items selection, or null when both lists are empty. */
export const selOf = (ids: string[], items: string[] = []): Selection =>
  ids.length || items.length ? { type: 'devices', ids, ...(items.length ? { items } : {}) } : null;

export function emptyDiagram(): Diagram {
  return { version: 1, name: 'Untitled', devices: [], links: [], vlans: DEFAULT_VLANS.map((v) => ({ ...v })), background: 'dots', gridSize: 22, bundles: [], items: [], overlays: [], connectors: [], autoBundle: { ...DEFAULT_AUTO }, cableStyle: 'orth' };
}

/**
 * Next free name for a copy. Group copies prefer a single-letter token (branch-a-rtr becomes branch-b-rtr),
 * otherwise a trailing number counts up (sw-01 becomes sw-02).
 */
export function bumpName(name: string, taken: Set<string>, preferLetter = false): string {
  const letter = (n: string) => {
    const m = n.match(/(^|[-_.])([a-y])([-_.]|$)/i);
    if (!m || m.index === undefined) return null;
    const at = m.index + m[1].length;
    return n.slice(0, at) + String.fromCharCode(m[2].charCodeAt(0) + 1) + n.slice(at + 1);
  };
  const number = (n: string) => {
    const m = n.match(/^(.*?)(\d+)$/);
    return m ? m[1] + String(Number(m[2]) + 1).padStart(m[2].length, '0') : null;
  };
  const step = (n: string) => (preferLetter ? letter(n) ?? number(n) : number(n) ?? letter(n));
  let cur = name;
  for (let i = 0; i < 60; i++) {
    const nx = step(cur);
    if (!nx) break;
    if (!taken.has(nx)) return nx;
    cur = nx;
  }
  for (let i = 2; ; i++) if (!taken.has(`${name}-${i}`)) return `${name}-${i}`;
}

/** Drop loom entries whose links are gone; a loom needs two links and its hub. */
function tidy(raw: Diagram): Diagram {
  let d = cleanOverlays(raw);
  if (d.connectors?.length) {
    const connectors = liveConnectors(d.connectors, d.devices, d.items);
    if (connectors.length !== d.connectors.length) d = { ...d, connectors };
  }
  if (!d.bundles?.length) return d;
  const ids = new Set(d.links.map((l) => l.id)), devs = new Set(d.devices.map((x) => x.id));
  const bundles = d.bundles.map((b) => ({ ...b, links: b.links.filter((x) => ids.has(x)) })).filter((b) => b.links.length > 1 && devs.has(b.hub));
  return { ...d, bundles };
}

/** Pick looms for a set of devices: repeatedly take the device that most of their links share. */
export function planBundles(d: Diagram, selected: string[]): Bundle[] {
  const S = new Set(selected);
  const taken = new Set((d.bundles ?? []).flatMap((b) => b.links));
  const kind = new Map(d.devices.map((x) => [x.id, x.kind]));
  // Only downlinks qualify, each counted for its upper end (the switch), never for the device below.
  let cand = d.links
    .filter((l) => (S.has(l.a) || S.has(l.b)) && !taken.has(l.id))
    .map((l) => ({ l, hub: loomHub(l, (id) => kind.get(id)) }))
    .filter((x): x is { l: Link; hub: string } => !!x.hub);
  const out: Bundle[] = [];
  for (;;) {
    const count = new Map<string, number>();
    for (const x of cand) count.set(x.hub, (count.get(x.hub) ?? 0) + 1);
    let hub = '', n = 0;
    for (const [id, c] of count) if (c > n) { hub = id; n = c; }
    if (n < 2) break;
    const members = cand.filter((x) => x.hub === hub).map((x) => x.l);
    out.push({ id: newId('loom'), hub, links: members.map((l) => l.id) });
    cand = cand.filter((x) => x.hub !== hub);
  }
  return out;
}

/** What gets copied: devices, zones/shapes/notes (zone contents included), and the links and looms among them. */
interface Part { devices: Device[]; items: Item[]; links: Link[]; bundles: Bundle[]; overlays: Overlay[]; connectors: Connector[] }
let clip: { part: Part; n: number } | null = null;

function partOf(d: Diagram, sel: Selection): Part | null {
  if (!sel || sel.type !== 'devices') return null;
  const all = withContents(d, sel.ids, sel.items ?? []);
  const ids = new Set(all.ids), its = new Set(all.its);
  const devices = d.devices.filter((x) => ids.has(x.id));
  const items = (d.items ?? []).filter((x) => its.has(x.id));
  if (!devices.length && !items.length) return null;
  const links = d.links.filter((l) => ids.has(l.a) && ids.has(l.b));
  const lids = new Set(links.map((l) => l.id));
  const bundles = (d.bundles ?? []).filter((b) => ids.has(b.hub) && b.links.every((x) => lids.has(x)));
  const overlays = (d.overlays ?? []).filter((o) => links.some((l) => l.tunnel === o.id));
  const connectors = (d.connectors ?? []).filter((c) => (ids.has(c.a) || its.has(c.a)) && (ids.has(c.b) || its.has(c.b)));
  return { devices, items, links, bundles, overlays, connectors };
}

function partBounds(p: Part) {
  const rs = [...p.devices.map(devRect), ...p.items.map(box)];
  return { x0: Math.min(...rs.map((r) => r.x)), y0: Math.min(...rs.map((r) => r.y)), x1: Math.max(...rs.map((r) => r.x + r.w)), y1: Math.max(...rs.map((r) => r.y + r.h)) };
}

/** Copies of a part, moved by dx/dy, into the current page: new ids, bumped hostnames, IPs cleared, groups kept together. */
function pasteInto(part: Part, dx: number, dy: number) {
  const st = useStore.getState();
  const map = new Map<string, string>(), itemMap = new Map<string, string>(), groups = new Map<string, string>();
  const asTemplate = part.devices.length > 1;
  const regroup = (g?: string) => { if (!g) return undefined; if (!groups.has(g)) groups.set(g, newId('grp')); return groups.get(g); };
  st.change((d) => {
    const taken = new Set(d.devices.map((x) => x.hostname));
    const copies: Device[] = part.devices.map((x) => {
      const id = newId('dev');
      map.set(x.id, id);
      const hostname = x.hostname ? bumpName(x.hostname, taken, asTemplate) : nextHostname(d, x.kind);
      taken.add(hostname);
      return { ...x, id, x: x.x + dx, y: x.y + dy, hostname, ip: '', label: undefined, locked: undefined, groupId: regroup(x.groupId) };
    });
    const lmap = new Map<string, string>();
    // Copied tunnels form their own overlay; an underlay cloud that wasn't copied is kept when it is on this page.
    const omap = new Map(part.overlays.map((o) => [o.id, newId('ovl')]));
    const overlays = [...(d.overlays ?? [])];
    for (const o of part.overlays) {
      const via = Object.fromEntries(Object.entries(o.via ?? {}).filter(([s]) => map.has(s)).map(([s, c]) => [map.get(s)!, map.get(c) ?? c]));
      const taken = new Set(overlays.map((x) => x.name));
      overlays.push({ ...o, id: omap.get(o.id)!, name: taken.has(o.name) ? bumpName(o.name, taken) : o.name, hub: o.hub && map.get(o.hub), via });
    }
    const links = part.links.map((l) => {
      const id = newId('lnk');
      lmap.set(l.id, id);
      return { ...l, id, a: map.get(l.a)!, b: map.get(l.b)!, aIp: undefined, bIp: undefined, ...(l.tunnel ? { tunnel: omap.get(l.tunnel) } : {}) };
    });
    const bundles = part.bundles.map((b) => ({ id: newId('loom'), hub: map.get(b.hub)!, links: b.links.map((x) => lmap.get(x)!) }));
    const itemCopies = part.items.map((x) => { const id = newId(x.type); itemMap.set(x.id, id); return { ...x, id, x: x.x + dx, y: x.y + dy, locked: undefined, groupId: regroup(x.groupId) }; });
    const end = (x: string) => map.get(x) ?? itemMap.get(x)!;
    const connectors = [...(d.connectors ?? []), ...part.connectors.map((c) => ({ ...c, id: newId('con'), a: end(c.a), b: end(c.b) }))];
    return { ...d, connectors, devices: [...d.devices, ...copies], links: [...d.links, ...links], bundles: [...(d.bundles ?? []), ...bundles], items: [...(d.items ?? []), ...itemCopies], overlays };
  });
  useStore.setState({ selection: selOf([...map.values()], [...itemMap.values()]) });
  st.settleMoved([...map.values()], [...itemMap.values()]);
}

interface PageSlot { id: string; name: string; diagram: Diagram; past: Diagram[]; future: Diagram[]; locked?: boolean; view?: Viewport }

export function nextHostname(d: Diagram, kind: DeviceKind): string {
  const prefix = KINDS[kind].prefix;
  const taken = new Set(d.devices.map((x) => x.hostname));
  for (let i = 1; ; i++) {
    const name = `${prefix}-${String(i).padStart(2, '0')}`;
    if (!taken.has(name)) return name;
  }
}

import type { Viewport } from './model/types';
export type { Viewport };

interface State {
  diagram: Diagram;
  past: Diagram[];
  future: Diagram[];
  lens: Lens;
  theme: Theme;
  tool: Tool;
  selection: Selection;
  libraryOpen: boolean;
  linkFrom: string | null;
  viewport: Viewport;
  /** Bumped when the canvas should fit the page (first visit to a page with no saved view). */
  fitNonce: number;
  dirty: boolean;
  propsCollapsed: boolean;
  /** The Project / VLANs card, shown with nothing selected, stays folded until asked for. */
  projectOpen: boolean;
  setProjectOpen: (open: boolean) => void;
  pages: PageSlot[];
  pageId: string;
  tableOpen: boolean;
  helpOpen: boolean;
  /** The Print / PDF preview is open. */
  printOpen: boolean;
  /** Presentation mode: full screen, read-only. */
  presenting: boolean;
  /** Draw the canvas in this theme for a moment (printing in light mode), leaving the rest of the app alone. */
  canvasTheme: Theme | null;
  setCanvasTheme: (t: Theme | null) => void;
  setPrintOpen: (on: boolean) => void;
  /** The device whose faceplate sheet is open. */
  faceplate: string | null;
  setFaceplate: (id: string | null) => void;
  /** The tunnel maker is open in the panel (with two or more routers, firewalls or L3 switches selected). */
  tunnelMaker: boolean;
  setTunnelMaker: (on: boolean) => void;
  /** Join the devices with tunnels as a new overlay. Returns its id, or null when fewer than two can end one. */
  createOverlay: (ids: string[], type: TunnelType, topo: TunnelTopo, hub?: string) => string | null;
  /** Add devices to an overlay and create the tunnels they are missing. Returns how many. */
  addSites: (id: string, ids: string[]) => number;
  updateOverlay: (id: string, patch: Partial<Pick<Overlay, 'name' | 'type' | 'topo' | 'hub' | 'via' | 'color'>>) => void;
  deleteOverlay: (id: string) => void;
  searchOpen: boolean;
  /** Show pressed shortcuts on screen (a preference, not saved in the project). */
  showKeys: boolean;
  /** Background effects (twinkles, circuit pulses, blueprint sweeps), per theme. An app preference. */
  twinkle: Record<Theme, boolean>;
  setTwinkle: (theme: Theme, on: boolean) => void;
  highlightVlan: number | null;
  /** Looms fanned out in the Physical lens (view state, not saved). */
  expanded: string[];
  /** Which shape the Shape tool draws. */
  shapeKind: ShapeKind;
  setShapeKind: (k: ShapeKind) => void;
  /** The zone, shape or note whose text is being edited on the canvas. */
  editing: string | null;
  setEditing: (id: string | null) => void;

  project: () => ProjectFile;
  loadProject: (p: ProjectFile, clean?: boolean) => void;
  addPage: () => void;
  switchPage: (id: string) => void;
  renamePage: (id: string, name: string) => void;
  duplicatePage: (id: string) => void;
  deletePage: (id: string) => void;
  movePage: (id: string, to: number) => void;
  togglePageLock: (id: string) => void;
  /** Is the page on screen locked? */
  pageLocked: () => boolean;
  stepPage: (dir: 1 | -1) => void;

  group: () => void;
  ungroup: () => void;
  toggleLock: () => void;
  /** Ctrl+B: bundle the selection, or unbundle it if it is already in looms. Returns what happened. */
  bundleSelection: () => 'bundled' | 'unbundled' | 'none';
  unbundle: (id: string) => void;
  toggleExpanded: (id: string, open?: boolean) => void;
  setTableOpen: (open: boolean) => void;
  setHelpOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  setShowKeys: (on: boolean) => void;
  setHighlightVlan: (id: number | null) => void;
  /** Change a VLAN ID everywhere it is used. Returns false for a duplicate or out-of-range ID. */
  renameVlanId: (from: number, to: number) => boolean;
  sortVlans: () => void;

  setPropsCollapsed: (c: boolean) => void;
  setLens: (l: Lens) => void;
  setTheme: (t: Theme) => void;
  setTool: (t: Tool) => void;
  select: (s: Selection) => void;
  setLibraryOpen: (open: boolean) => void;
  setLinkFrom: (id: string | null) => void;
  setViewport: (v: Viewport) => void;

  /** Save an undo point before a change that is applied in several steps, like a drag. */
  checkpoint: () => void;
  /** `merge` names what is being typed or dragged: changes with the same name in quick succession are one undo step. */
  change: (fn: (d: Diagram) => Diagram, record?: boolean, merge?: string) => void;
  /** Canvas or Paper mode for the page on screen. Paper drops a sheet centered on the drawing, scaled to fit. */
  setPaperMode: (on: boolean) => void;
  setPaper: (p: Paper) => void;
  undo: () => void;
  redo: () => void;

  addDevice: (kind: DeviceKind, x: number, y: number) => string;
  /** Add a zone, shape or note and select it. Returns its id ('' on a locked page). */
  addItem: (it: Omit<Item, 'id'>) => string;
  updateItem: (id: string, patch: Partial<Item>, record?: boolean) => void;
  /** A zone's collapse button: folds its sub-zones, or itself when it has none. */
  toggleZone: (id: string) => void;
  /** Bring the selected shapes and notes forward or send them back (zones stack by size). */
  restack: (dir: 'front' | 'back' | 1 | -1) => void;
  moveDevice: (id: string, x: number, y: number) => void;
  /** Move devices and, optionally, zones/shapes/notes (by top-left corner) in one step. */
  moveDevices: (pos: Record<string, { x: number; y: number }>, record?: boolean, items?: Record<string, { x: number; y: number; w?: number; h?: number }>) => void;
  selectAll: () => void;
  updateDevice: (id: string, patch: Partial<Device>) => void;
  setLabel: (id: string, label: LabelPlacement | undefined) => void;
  addLink: (a: string, b: string) => string | null;
  /** Draw an arrow between notes, shapes and devices. Returns its id (the existing one if already drawn). */
  addConnector: (a: string, b: string) => string | null;
  updateConnector: (id: string, patch: Partial<Connector>) => void;
  /** Connect the selected devices to one hub. 'pick' = waiting for the user to click the hub. */
  connectMany: (target?: string) => ConnectResult | 'pick' | 'ambiguous' | 'none';
  /** Devices waiting to be connected to whatever gets clicked next. */
  connectPick: string[] | null;
  setConnectPick: (ids: string[] | null) => void;
  updateLink: (id: string, patch: Partial<Link>) => void;
  deleteSelection: () => void;
  duplicateSelection: () => void;
  /** Copy the selection (a zone brings its contents) to the app clipboard. Returns how many things. */
  copySelection: () => number;
  cutSelection: () => number;
  /** Paste the clipboard, centred on a canvas point if given, else offset from the last paste. */
  paste: (at?: { x: number; y: number }) => boolean;
  canPaste: () => boolean;
  /** Apply the nesting rules (push below zone strips, grow parents) to what just moved, was drawn or resized. */
  settleMoved: (devIds: string[], itemIds: string[], mode?: 'move' | 'resize') => void;
  updateVlans: (v: Vlan[]) => void;
  setDiagram: (d: Diagram, clean?: boolean) => void;
  markSaved: () => void;
}

/** A new link between two devices with sensible ports, mode and VLANs, or null when either side is out of ports. */
export function makeLink(d: Diagram, a: string, b: string): Link | null {
  const A = d.devices.find((x) => x.id === a), B = d.devices.find((x) => x.id === b);
  if (!A || !B || a === b) return null;
  // An IP phone takes its uplink on SW and passes a PC through on PC.
  const pick = (X: Device, other: Device) => {
    const free = freePorts(X, d.links, undefined, other);
    if (X.kind !== 'phone') return free[0];
    const want = ['switch', 'l3'].includes(other.kind) ? 'SW' : 'PC';
    return free.includes(want) ? want : free[0];
  };
  const pa = pick(A, B), pb = pick(B, A);
  if (!pa || !pb) return null;
  const mode = suggestMode(A, B);
  const fast = /^(Te|Twe|Fo|Hu)/.test(pa) && /^(Te|Twe|Fo|Hu)/.test(pb);
  const phone = A.kind === 'phone' ? A : B.kind === 'phone' ? B : null;
  let vlans = mode === 'access' ? [d.vlans[0]?.id ?? 1] : [];
  let voiceVlan: number | undefined;
  if (phone && (pa === 'SW' && A === phone || pb === 'SW' && B === phone))
    voiceVlan = d.vlans.find((v) => /voice/i.test(v.name))?.id;
  if (phone && (pa === 'PC' && A === phone || pb === 'PC' && B === phone)) {
    // The PC behind a phone lands in the phone's data VLAN.
    const up = d.links.find((l) => (l.a === phone.id && l.aPort === 'SW') || (l.b === phone.id && l.bPort === 'SW'));
    if (up?.vlans.length) vlans = [up.vlans[0]];
  }
  return {
    id: newId('lnk'), a, b, aPort: pa, bPort: pb, mode, vlans, ...(voiceVlan ? { voiceVlan } : {}),
    cable: fast ? 'om34' : 'copper', speed: fast ? '10g' : '1g',
  };
}

/**
 * Devices that already have their cable: anything with a link, except a phone whose only
 * link is the PC hanging off its PC port (it still needs its uplink).
 */
export function wiredSet(d: Diagram): Set<string> {
  const out = new Set<string>();
  const kind = new Map(d.devices.map((x) => [x.id, x.kind]));
  for (const l of d.links.filter((x) => !x.tunnel))
    for (const [me, port] of [[l.a, l.aPort], [l.b, l.bPort]] as const)
      if (kind.get(me) !== 'phone' || port !== 'PC') out.add(me);
  return out;
}

export type ConnectResult = { made: number; chained: number; full: number; skipped: number; hub: string; ports: string[] };

/**
 * Wire many devices to one hub in a single step. Devices that already have a link are skipped;
 * ports are handed out left to right (top to bottom on a tie) so the cables don't cross.
 */
export function planConnect(d: Diagram, hub: string, ids: string[]): { links: Link[]; result: ConnectResult } {
  const devs = d.devices.filter((x) => ids.includes(x.id) && x.id !== hub);
  const wired = wiredSet(d);
  const loose = devs.filter((x) => !wired.has(x.id));
  // PCs daisy-chain behind phones first: each loose PC takes the nearest selected phone with a free PC port.
  const pcBusy = new Set(d.links.flatMap((l) => [l.aPort === 'PC' ? l.a : '', l.bPort === 'PC' ? l.b : '']));
  const phones = devs.filter((x) => x.kind === 'phone' && !pcBusy.has(x.id));
  const chain: [Device, Device][] = [];
  for (const pc of loose.filter((x) => x.kind === 'endpoint').sort((p, q) => p.x - q.x || p.y - q.y)) {
    if (!phones.length) break;
    const near = phones.reduce((b, ph) => (Math.hypot(ph.x - pc.x, ph.y - pc.y) < Math.hypot(b.x - pc.x, b.y - pc.y) ? ph : b));
    phones.splice(phones.indexOf(near), 1);
    chain.push([near, pc]);
  }
  const chained = new Set(chain.map(([, pc]) => pc.id));
  // Everything else (phones included) goes to the switch, ports handed out left to right.
  const todo = loose.filter((x) => !chained.has(x.id)).sort((p, q) => p.x - q.x || p.y - q.y);
  let work = d;
  const up: Link[] = [];
  for (const dev of todo) {
    const l = makeLink(work, hub, dev.id);
    if (!l) break;
    up.push(l);
    work = { ...work, links: [...work.links, l] };
  }
  // Phone-to-PC after the uplinks, so each PC lands in its phone's data VLAN.
  const behind: Link[] = [];
  for (const [ph, pc] of chain) {
    const l = makeLink(work, ph.id, pc.id);
    if (!l) continue;
    behind.push(l);
    work = { ...work, links: [...work.links, l] };
  }
  return {
    links: [...up, ...behind],
    result: { made: up.length + behind.length, chained: behind.length, full: todo.length - up.length, skipped: devs.length - loose.length, hub, ports: up.map((l) => l.aPort) },
  };
}

/** Each site's underlay, where its cables lead to one obvious carrier cloud. */
const underlays = (d: Diagram, sites: string[]) =>
  Object.fromEntries(sites.map((x) => [x, nearestCloud(d, x)]).filter((x): x is [string, string] => !!x[1]));

const HISTORY = 100;

/** The last mergeable change: what it was, when, and the history it left behind. */
let typing: { key: string; t: number; past: Diagram[] } | null = null;
const TYPED = ['hostname', 'ip', 'model', 'serial', 'location', 'notes', 'circuit', 'subnet', 'aIp', 'bIp', 'aPort', 'bPort', 'text', 'label', 'color'];
/** A merge key for a patch made only of typed (or color-picked) fields. */
const typed = (id: string, patch: object) => {
  const keys = Object.keys(patch);
  return keys.length && keys.every((k) => TYPED.includes(k)) ? `${id}:${keys.join()}` : undefined;
};

export const useStore = create<State>((set, get) => ({
  diagram: emptyDiagram(),
  past: [],
  future: [],
  lens: 'logical',
  theme: typeof localStorage !== 'undefined' && localStorage.getItem('patchbay-theme') === 'dark' ? 'dark' : 'light',
  tool: 'select',
  selection: null,
  libraryOpen: false,
  linkFrom: null,
  connectPick: null,
  viewport: { x: 0, y: 0, zoom: 1 },
  fitNonce: 0,
  dirty: false,
  projectOpen: false,
  setProjectOpen: (projectOpen) => set({ projectOpen }),
  propsCollapsed: typeof localStorage !== 'undefined' && localStorage.getItem('patchbay-props') === 'collapsed',
  pages: [{ id: 'page_1', name: 'Page 1', diagram: emptyDiagram(), past: [], future: [] }],
  pageId: 'page_1',
  tableOpen: false,
  helpOpen: false,
  printOpen: false,
  presenting: false,
  canvasTheme: null,
  setCanvasTheme: (canvasTheme) => set({ canvasTheme }),
  setPrintOpen: (printOpen) => set({ printOpen }),
  faceplate: null,
  setFaceplate: (faceplate) => set({ faceplate }),
  tunnelMaker: false,
  setTunnelMaker: (tunnelMaker) => set(tunnelMaker ? { tunnelMaker, propsCollapsed: false } : { tunnelMaker }),
  createOverlay: (ids, type, topo, hub) => {
    if (get().pageLocked()) return null;
    const d = get().diagram;
    const devs = d.devices.filter((x) => ids.includes(x.id) && canTunnel(x));
    if (devs.length < 2) return null;
    const t: TunnelTopo = topo === 'p2p' && devs.length > 2 ? 'hub' : topo;
    const h = t === 'hub' ? (devs.some((x) => x.id === hub) ? hub : guessHub(devs)) : undefined;
    const sites = devs.map((x) => x.id);
    const o: Overlay = { id: newId('ovl'), name: overlayName(d, type), type, topo: t, hub: h, via: underlays(d, sites) };
    get().change((x) => ({ ...x, overlays: [...(x.overlays ?? []), o], links: addTunnels(x.links, o, tunnelPairs(t, sites, h), () => newId('tun')) }));
    const first = overlayLinks(get().diagram, o.id)[0];
    set({ tunnelMaker: false, selection: { type: 'link', id: first.id } });
    return o.id;
  },
  addSites: (id, ids) => {
    if (get().pageLocked()) return 0;
    const d = get().diagram;
    const o0 = d.overlays?.find((x) => x.id === id);
    if (!o0) return 0;
    const old = overlaySites(d, id);
    const fresh = d.devices.filter((x) => ids.includes(x.id) && canTunnel(x) && !old.includes(x.id)).map((x) => x.id);
    if (!fresh.length) return 0;
    // A third site can't be point-to-point: the first end becomes the hub.
    const o: Overlay = { ...o0, ...(o0.topo === 'p2p' ? { topo: 'hub' as const, hub: old[0] } : {}), via: { ...o0.via, ...underlays(d, fresh) } };
    // Only tunnels to the new sites: one deleted on purpose between older sites stays deleted.
    const pairs = tunnelPairs(o.topo, [...old, ...fresh], o.hub).filter(([a, b]) => fresh.includes(a) || fresh.includes(b));
    const links = addTunnels(d.links, o, pairs, () => newId('tun'));
    get().change((x) => ({ ...x, links, overlays: x.overlays!.map((y) => (y.id === id ? o : y)) }));
    return links.length - d.links.length;
  },
  updateOverlay: (id, patch) => {
    if (get().pageLocked()) return;
    get().change((d) => {
      const cur = d.overlays?.find((x) => x.id === id);
      if (!cur) return d;
      const o: Overlay = { ...cur, ...patch };
      let links = d.links;
      if (patch.topo || patch.hub) {
        // Rebuild to the new shape: tunnels that still belong keep their details.
        const sites = overlaySites(d, id);
        if (o.topo === 'p2p' && sites.length > 2) return d;
        o.hub = o.topo === 'hub' ? o.hub ?? guessHub(d.devices.filter((x) => sites.includes(x.id))) : undefined;
        const pairs = tunnelPairs(o.topo, sites, o.hub);
        const want = new Set(pairs.map((p) => [...p].sort().join('|')));
        links = addTunnels(links.filter((l) => l.tunnel !== id || want.has([l.a, l.b].sort().join('|'))), o, pairs, () => newId('tun'));
      }
      if (patch.type && patch.type !== cur.type) {
        // Default interface names follow the type (Tunnel0 becomes wg0); names typed by hand stay.
        const auto = new RegExp(`^${TUNNELS[cur.type].prefix}\\d+$`);
        if (o.name === overlayName({ overlays: d.overlays!.filter((x) => x.id !== id) }, cur.type)) o.name = overlayName({ overlays: d.overlays!.filter((x) => x.id !== id) }, o.type);
        const same = TUNNELS[cur.type].prefix === TUNNELS[o.type].prefix && TUNNELS[cur.type].multipoint === TUNNELS[o.type].multipoint;
        const done: Link[] = links.filter((l) => l.tunnel !== id);
        if (!same) for (const l of links.filter((x) => x.tunnel === id))
          done.push({ ...l, aPort: auto.test(l.aPort) ? tunnelIf(done, l.a, o) : l.aPort, bPort: auto.test(l.bPort) ? tunnelIf(done, l.b, o) : l.bPort });
        const by = new Map(done.map((l) => [l.id, l]));
        links = links.map((l) => by.get(l.id) ?? l);
      }
      return { ...d, links, overlays: d.overlays!.map((x) => (x.id === id ? o : x)) };
    }, true, typed(id, patch));
    // The selected tunnel may be one the new shape dropped.
    const sel = get().selection;
    if (sel?.type === 'link' && !get().diagram.links.some((l) => l.id === sel.id)) {
      const first = overlayLinks(get().diagram, id)[0];
      set({ selection: first ? { type: 'link', id: first.id } : null });
    }
  },
  deleteOverlay: (id) => {
    if (get().pageLocked()) return;
    get().change((d) => ({ ...d, links: d.links.filter((l) => l.tunnel !== id) }));
    set({ selection: null });
  },
  searchOpen: false,
  showKeys: typeof localStorage === 'undefined' || localStorage.getItem('patchbay-keys') !== 'off',
  twinkle: {
    light: typeof localStorage !== 'undefined' && localStorage.getItem('patchbay-twinkle-light') === 'on',
    dark: typeof localStorage === 'undefined' || localStorage.getItem('patchbay-twinkle-dark') !== 'off',
  },
  highlightVlan: null,
  expanded: [],
  shapeKind: 'rect',
  editing: null,
  setShapeKind: (shapeKind) => set({ shapeKind, tool: 'shape', libraryOpen: false, linkFrom: null }),
  setEditing: (editing) => {
    // A note left empty disappears.
    const prev = get().editing;
    const it = prev && prev !== editing ? get().diagram.items?.find((x) => x.id === prev) : undefined;
    if (it?.type === 'note' && !it.text?.trim()) {
      get().change((d) => ({ ...d, items: (d.items ?? []).filter((x) => x.id !== it.id) }), false);
      set((s) => ({ selection: selItems(s.selection).includes(it.id) ? null : s.selection }));
    }
    set({ editing });
  },

  project: () => {
    const s = get();
    const d = s.diagram;
    return {
      version: 2, name: d.name, vlans: d.vlans, background: d.background, gridSize: d.gridSize, autoBundle: d.autoBundle ?? { ...DEFAULT_AUTO },
      ...(d.canvasColors ? { canvasColors: d.canvasColors } : {}),
      cableStyle: d.cableStyle ?? 'auto',
      ...(d.tunnelIps === false ? { tunnelIps: false } : {}),
      ...(d.perfMode !== undefined ? { perfMode: d.perfMode } : {}),
      activePage: s.pageId,
      pages: s.pages.map((p) => {
        const x = p.id === s.pageId ? d : p.diagram;
        const view = p.id === s.pageId ? s.viewport : p.view;
        return { id: p.id, name: p.name, devices: x.devices, links: x.links, bundles: x.bundles ?? [], ...(x.items?.length ? { items: x.items } : {}), ...(x.overlays?.length ? { overlays: x.overlays } : {}), ...(x.connectors?.length ? { connectors: x.connectors } : {}), ...(x.paper ? { paper: x.paper } : {}), ...(p.locked ? { locked: true } : {}), ...(view ? { view } : {}) };
      }),
    };
  },
  loadProject: (p, clean = true) => {
    const pages: PageSlot[] = p.pages.map((pg) => ({ id: pg.id, name: pg.name, diagram: pageDiagram(p, pg), past: [], future: [], ...(pg.locked ? { locked: true } : {}), ...(pg.view ? { view: pg.view } : {}) }));
    const active = pages.find((x) => x.id === p.activePage) ?? pages[0];
    set((s) => ({ pages, pageId: active.id, diagram: active.diagram, past: [], future: [], selection: null, editing: null, dirty: !clean, expanded: [], highlightVlan: null,
      ...(active.view ? { viewport: active.view } : { fitNonce: s.fitNonce + 1 }) }));
  },
  switchPage: (id) => set((s) => {
    if (id === s.pageId) return {};
    const target = s.pages.find((p) => p.id === id);
    if (!target) return {};
    const d = s.diagram;
    const shared = { name: d.name, vlans: d.vlans, background: d.background, gridSize: d.gridSize, autoBundle: d.autoBundle, canvasColors: d.canvasColors, cableStyle: d.cableStyle, tunnelIps: d.tunnelIps, perfMode: d.perfMode };
    const pages = s.pages.map((p) => (p.id === s.pageId ? { ...p, diagram: d, past: s.past, future: s.future, view: s.viewport } : p));
    // Each page keeps its own pan and zoom; a page never visited fits its content.
    const vp = target.view ? { viewport: target.view } : { fitNonce: s.fitNonce + 1 };
    return { pages, pageId: id, diagram: { ...target.diagram, ...shared }, past: target.past, future: target.future, selection: null, linkFrom: null, expanded: [], editing: null, ...vp };
  }),
  addPage: () => {
    const s = get();
    const taken = new Set(s.pages.map((p) => p.name));
    let n = s.pages.length + 1;
    while (taken.has(`Page ${n}`)) n++;
    const id = newId('page');
    set({ pages: [...s.pages, { id, name: `Page ${n}`, diagram: { ...s.diagram, devices: [], links: [], bundles: [], items: [], overlays: [], connectors: [], paper: undefined }, past: [], future: [] }], dirty: true });
    get().switchPage(id);
  },
  renamePage: (id, name) => set((s) => ({ pages: s.pages.map((p) => (p.id === id ? { ...p, name } : p)), dirty: true })),
  duplicatePage: (id) => {
    const s = get();
    const src = s.pages.find((p) => p.id === id);
    if (!src) return;
    const d = id === s.pageId ? s.diagram : src.diagram;
    const nid = newId('page');
    const taken = new Set(s.pages.map((p) => p.name));
    let name = `${src.name} copy`;
    for (let i = 2; taken.has(name); i++) name = `${src.name} copy ${i}`;
    const i = s.pages.findIndex((p) => p.id === id);
    const pages = [...s.pages];
    pages.splice(i + 1, 0, { id: nid, name, diagram: structuredClone(d), past: [], future: [], ...(id === s.pageId ? { view: s.viewport } : src.view ? { view: src.view } : {}) });
    set({ pages, dirty: true });
    get().switchPage(nid);
  },
  togglePageLock: (id) => set((s) => ({ pages: s.pages.map((p) => (p.id === id ? { ...p, locked: !p.locked } : p)), dirty: true, ...(id === s.pageId ? { selection: null } : {}) })),
  pageLocked: () => { const s = get(); return !!s.pages.find((p) => p.id === s.pageId)?.locked; },
  deletePage: (id) => {
    const s = get();
    if (s.pages.length < 2) return;
    const i = s.pages.findIndex((p) => p.id === id);
    if (id === s.pageId) get().switchPage(s.pages[i === 0 ? 1 : i - 1].id);
    set((x) => ({ pages: x.pages.filter((p) => p.id !== id), dirty: true }));
  },
  movePage: (id, to) => set((s) => {
    const pages = [...s.pages];
    const from = pages.findIndex((p) => p.id === id);
    if (from < 0) return {};
    const [p] = pages.splice(from, 1);
    pages.splice(Math.max(0, Math.min(pages.length, to)), 0, p);
    return { pages, dirty: true };
  }),
  stepPage: (dir) => {
    const s = get();
    const i = s.pages.findIndex((p) => p.id === s.pageId);
    const next = s.pages[(i + dir + s.pages.length) % s.pages.length];
    if (next) get().switchPage(next.id);
  },

  group: () => {
    if (get().pageLocked()) return;
    const sel = get().selection;
    if (sel?.type !== 'devices' || sel.ids.length + selItems(sel).length < 2) return;
    const gid = newId('grp');
    const ids = new Set([...sel.ids, ...selItems(sel)]);
    get().change((d) => ({ ...d, devices: d.devices.map((x) => (ids.has(x.id) ? { ...x, groupId: gid } : x)), items: (d.items ?? []).map((x) => (ids.has(x.id) ? { ...x, groupId: gid } : x)) }));
  },
  ungroup: () => {
    if (get().pageLocked()) return;
    const sel = get().selection;
    if (sel?.type !== 'devices') return;
    const ids = new Set([...sel.ids, ...selItems(sel)]);
    const d0 = get().diagram;
    const gids = new Set([...d0.devices, ...(d0.items ?? [])].filter((x) => ids.has(x.id) && x.groupId).map((x) => x.groupId));
    if (!gids.size) return;
    const free = <T extends { groupId?: string }>(x: T): T => (x.groupId && gids.has(x.groupId) ? { ...x, groupId: undefined } : x);
    get().change((d) => ({ ...d, devices: d.devices.map(free), items: (d.items ?? []).map(free) }));
  },
  toggleLock: () => {
    const sel = get().selection;
    if (sel?.type !== 'devices' || !sel.ids.length && !selItems(sel).length) return;
    const ids = new Set([...sel.ids, ...selItems(sel)]);
    const d0 = get().diagram;
    const lock = [...d0.devices, ...(d0.items ?? [])].some((x) => ids.has(x.id) && !x.locked);
    const flip = <T extends { id: string; locked?: boolean }>(x: T): T => (ids.has(x.id) ? { ...x, locked: lock || undefined } : x);
    get().change((d) => ({ ...d, devices: d.devices.map(flip), items: (d.items ?? []).map(flip) }));
  },
  bundleSelection: () => {
    if (get().pageLocked()) return 'none';
    const sel = get().selection;
    if (sel?.type === 'bundle') { get().unbundle(sel.id); return 'unbundled'; }
    if (sel?.type !== 'devices') return 'none';
    const d0 = get().diagram;
    // Toggle: devices already in looms get unbundled.
    const touching = loomsTouching(d0, sel.ids);
    if (touching.length) {
      // Every freed link opts out of auto-bundling, or an automatic loom would grab it right back.
      const freed = new Set(touching.flatMap((b) => b.links));
      const drop = new Set(touching.map((b) => b.id));
      get().change((d) => ({ ...d, bundles: (d.bundles ?? []).filter((b) => !drop.has(b.id)), links: d.links.map((l) => (freed.has(l.id) ? { ...l, noBundle: true } : l)) }));
      set((s) => ({ expanded: s.expanded.filter((x) => !drop.has(x)) }));
      return 'unbundled';
    }
    const made = sel.ids.length === 1 ? sideBundles(d0, sel.ids[0], () => newId('loom')) : planBundles(d0, sel.ids);
    if (!made.length) return 'none';
    const ids = new Set(made.flatMap((b) => b.links));
    get().change((d) => ({ ...d, bundles: [...(d.bundles ?? []), ...made], links: d.links.map((l) => (ids.has(l.id) && l.noBundle ? { ...l, noBundle: undefined } : l)) }));
    if (made.length === 1) set({ selection: { type: 'bundle', id: made[0].id } });
    return 'bundled';
  },
  unbundle: (id) => {
    if (get().pageLocked()) return;
    const b = effectiveBundles(get().diagram).find((x) => x.id === id);
    if (!b) return;
    // Freed links opt out of auto-bundling, or an automatic loom would grab them right back.
    const ids = new Set(b.links);
    get().change((x) => ({ ...x, bundles: (x.bundles ?? []).filter((y) => y.id !== id), links: x.links.map((l) => (ids.has(l.id) ? { ...l, noBundle: true } : l)) }));
    // Leave the switch selected so the next Ctrl+B bundles it again.
    set((s) => ({ selection: { type: 'devices', ids: [b.hub] }, expanded: s.expanded.filter((x) => x !== id) }));
  },
  toggleExpanded: (id, open) => set((s) => {
    const on = open ?? !s.expanded.includes(id);
    return { expanded: on ? [...s.expanded.filter((x) => x !== id), id] : s.expanded.filter((x) => x !== id) };
  }),
  setTableOpen: (tableOpen) => set((s) => ({ tableOpen, highlightVlan: tableOpen ? s.highlightVlan : null })),
  setHighlightVlan: (highlightVlan) => set({ highlightVlan }),
  setHelpOpen: (helpOpen) => set({ helpOpen, searchOpen: helpOpen ? false : get().searchOpen }),
  setSearchOpen: (searchOpen) => set({ searchOpen, helpOpen: searchOpen ? false : get().helpOpen }),
  setTwinkle: (theme, on) => { localStorage.setItem(`patchbay-twinkle-${theme}`, on ? 'on' : 'off'); set((s) => ({ twinkle: { ...s.twinkle, [theme]: on } })); },
  setShowKeys: (showKeys) => { localStorage.setItem('patchbay-keys', showKeys ? 'on' : 'off'); set({ showKeys }); },
  renameVlanId: (from, to) => {
    const s = get();
    if (from === to) return true;
    if (!Number.isInteger(to) || to < 1 || to > 4094 || s.diagram.vlans.some((v) => v.id === to)) return false;
    const remap = (links: Link[]) => links.map((l) => ({
      ...l,
      vlans: l.vlans.map((v) => (v === from ? to : v)).sort((x, y) => x - y),
      ...(l.voiceVlan === from ? { voiceVlan: to } : {}),
      ...(l.nativeVlan === from ? { nativeVlan: to } : {}),
    }));
    set({ pages: s.pages.map((p) => (p.id === s.pageId ? p : { ...p, diagram: { ...p.diagram, links: remap(p.diagram.links) } })) });
    get().change((d) => ({ ...d, vlans: d.vlans.map((v) => (v.id === from ? { ...v, id: to } : v)).sort((x, y) => x.id - y.id), links: remap(d.links) }));
    if (s.highlightVlan === from) set({ highlightVlan: to });
    return true;
  },
  sortVlans: () => {
    const v = get().diagram.vlans;
    if (v.every((x, i) => i === 0 || v[i - 1].id <= x.id)) return;
    get().change((d) => ({ ...d, vlans: [...d.vlans].sort((x, y) => x.id - y.id) }), false);
  },

  setPropsCollapsed: (propsCollapsed) => { localStorage.setItem('patchbay-props', propsCollapsed ? 'collapsed' : 'open'); set({ propsCollapsed }); },
  // Trace is a Logical-view tool: leaving that view drops back to Select.
  setLens: (lens) => set(lens !== 'logical' && get().tool === 'trace' ? { lens, tool: 'select', selection: null } : { lens }),
  setTheme: (theme) => set({ theme }),
  setTool: (tool) => { if (get().editing) get().setEditing(null); const was = get().tool;
    // Trace starts and ends with nothing picked, so the edit panel never opens on a traced cable.
    set({ tool, libraryOpen: tool === 'device', linkFrom: null, ...(tool !== was && (tool === 'trace' || was === 'trace') ? { selection: null } : {}) }); },
  select: (selection) => set({ selection, tunnelMaker: false }),
  setLibraryOpen: (libraryOpen) => set({ libraryOpen, tool: libraryOpen ? 'device' : 'select' }),
  setLinkFrom: (linkFrom) => set({ linkFrom }),
  setViewport: (viewport) => set({ viewport }),

  checkpoint: () => set((s) => ({ past: [...s.past.slice(-HISTORY + 1), s.diagram], future: [] })),
  setPaperMode: (on) => {
    const p = get().diagram.paper;
    if (on) get().change((x) => ({ ...x, paper: fitPaper(x, x.paper?.size ?? 'letter', undefined, labelBoxes(x, get().lens)) }));
    else if (p?.on) get().change((x) => ({ ...x, paper: { ...p, on: false } }));
  },
  setPaper: (p) => get().change((x) => ({ ...x, paper: p })),
  change: (fn, record = true, merge) => {
    const now = Date.now();
    // Same field, within a second of the last keystroke, and nothing else has touched the history since.
    if (record && merge && typing?.key === merge && now - typing.t < 1000 && typing.past === get().past) record = false;
    set((s) => ({
      diagram: tidy(fn(s.diagram)),
      dirty: true,
      ...(record ? { past: [...s.past.slice(-HISTORY + 1), s.diagram], future: [] } : {}),
    }));
    typing = merge ? { key: merge, t: now, past: get().past } : null;
  },
  undo: () =>
    set((s) => {
      if (!s.past.length) return {};
      const prev = s.past[s.past.length - 1];
      return { diagram: { ...prev, perfMode: s.diagram.perfMode }, past: s.past.slice(0, -1), future: [s.diagram, ...s.future], selection: null, editing: null, dirty: true };
    }),
  redo: () =>
    set((s) => {
      if (!s.future.length) return {};
      return { diagram: { ...s.future[0], perfMode: s.diagram.perfMode }, future: s.future.slice(1), past: [...s.past, s.diagram], selection: null, editing: null, dirty: true };
    }),

  addDevice: (kind, x, y) => {
    if (get().pageLocked()) return '';
    const id = newId('dev');
    const info = KINDS[kind];
    get().change((d) => ({
      ...d,
      devices: [...d.devices, {
        id, kind, x, y, hostname: nextHostname(d, kind), ip: '',
        ...(info.ports ? { ports: { ...info.ports } } : {}),
        ...(kind === 'cloud' ? { circuit: { ...EMPTY_CIRCUIT } } : {}),
      }],
    }));
    set({ selection: { type: 'devices', ids: [id] } });
    return id;
  },
  addItem: (it) => {
    if (get().pageLocked()) return '';
    const id = newId(it.type);
    const n: Item = { ...it, id };
    if (keepsAspect(n)) n.w = n.h = Math.max(n.w, n.h);
    get().change((d) => ({ ...d, items: [...(d.items ?? []), n] }));
    set({ selection: { type: 'devices', ids: [], items: [id] } });
    return id;
  },
  updateItem: (id, patch, record = true) => get().change((d) => ({
    ...d,
    items: (d.items ?? []).map((x) => {
      if (x.id !== id) return x;
      const n = { ...x, ...patch };
      n.w = Math.max(MIN_W, n.w); n.h = Math.max(MIN_H, n.h);
      if (keepsAspect(n) && n.w !== n.h) n.w = n.h = Math.max(n.w, n.h);
      return n;
    }),
  }), record, typed(id, patch)),
  toggleZone: (id) => {
    const items = get().diagram.items ?? [];
    const z = items.find((x) => x.id === id);
    if (!z || z.type !== 'zone') return;
    const t = collapseTargets(items, z);
    const ids = new Set(t.ids);
    get().change((d) => ({ ...d, items: (d.items ?? []).map((x) => (ids.has(x.id) ? { ...x, collapsed: t.collapsed || undefined } : x)) }));
  },
  restack: (dir) => {
    if (get().pageLocked()) return;
    const ids = new Set(selItems(get().selection));
    if (!ids.size) return;
    get().change((d) => {
      const list = [...(d.items ?? [])];
      if (dir === 'front' || dir === 'back') {
        const mine = list.filter((x) => ids.has(x.id)), rest = list.filter((x) => !ids.has(x.id));
        return { ...d, items: dir === 'front' ? [...rest, ...mine] : [...mine, ...rest] };
      }
      // One step past the next item of the same kind that overlaps it.
      const order = dir === 1 ? [...list.keys()].reverse() : [...list.keys()];
      for (const i of order) {
        if (!ids.has(list[i].id)) continue;
        const me = box(list[i]);
        for (let j = i + dir; j >= 0 && j < list.length; j += dir) {
          if (ids.has(list[j].id) || list[j].type !== list[i].type) continue;
          const o = box(list[j]);
          const hit = me.x < o.x + o.w && o.x < me.x + me.w && me.y < o.y + o.h && o.y < me.y + me.h;
          if (!hit) continue;
          const [x] = list.splice(i, 1);
          list.splice(j, 0, x);
          break;
        }
      }
      return { ...d, items: list };
    });
  },
  moveDevice: (id, x, y) => !get().pageLocked() && get().change((d) => ({ ...d, devices: d.devices.map((v) => (v.id === id ? { ...v, x, y } : v)) }), false),
  moveDevices: (pos, record = false, items) => {
    if (get().pageLocked()) return;
    const lk = lockedSet(get().diagram);
    get().change((d) => ({
      ...d,
      devices: d.devices.map((v) => (pos[v.id] && !lk.has(v.id) ? { ...v, ...pos[v.id] } : v)),
      ...(items ? { items: (d.items ?? []).map((v) => (items[v.id] && !lk.has(v.id) ? { ...v, ...items[v.id] } : v)) } : {}),
    }), record);
  },
  settleMoved: (devIds, itemIds, mode = 'move') => {
    if (get().pageLocked() || !devIds.length && !itemIds.length) return;
    const d = get().diagram;
    const r = settle(d, devIds, itemIds, mode, d.gridSize / 2);
    if (!Object.keys(r.devices).length && !Object.keys(r.items).length) return;
    get().change((x) => ({
      ...x,
      devices: x.devices.map((v) => (r.devices[v.id] ? { ...v, ...r.devices[v.id] } : v)),
      items: (x.items ?? []).map((v) => (r.items[v.id] ? { ...v, x: r.items[v.id].x, y: r.items[v.id].y, ...(v.type === 'note' ? { w: r.items[v.id].w } : { w: r.items[v.id].w, h: r.items[v.id].h }) } : v)),
    }), false);
  },
  selectAll: () => set((s) => ({ selection: selOf(s.diagram.devices.map((x) => x.id), (s.diagram.items ?? []).map((x) => x.id)) })),
  updateDevice: (id, patch) => get().change((d) => ({ ...d, devices: d.devices.map((v) => (v.id === id ? { ...v, ...patch } : v)) }), true, typed(id, patch)),
  setLabel: (id, label) => get().change((d) => ({ ...d, devices: d.devices.map((v) => (v.id === id ? { ...v, label } : v)) })),

  addLink: (a, b) => {
    if (get().pageLocked()) return null;
    const link = makeLink(get().diagram, a, b);
    if (!link) return null;
    get().change((x) => ({ ...x, links: [...x.links, link] }));
    set({ selection: { type: 'link', id: link.id } });
    return link.id;
  },
  addConnector: (a, b) => {
    if (get().pageLocked() || a === b) return null;
    const d = get().diagram;
    const ok = (id: string) => d.devices.some((x) => x.id === id) || !!d.items?.some((x) => x.id === id && connectable(x));
    if (!ok(a) || !ok(b)) return null;
    const have = d.connectors?.find((c) => c.a === a && c.b === b);
    const id = have?.id ?? newId('con');
    if (!have) get().change((x) => ({ ...x, connectors: [...(x.connectors ?? []), { id, a, b }] }));
    set({ selection: { type: 'connector', id } });
    return id;
  },
  updateConnector: (id, patch) => { if (!get().pageLocked()) get().change((d) => ({ ...d, connectors: (d.connectors ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)) }), true, typed(id, patch)); },
  connectMany: (target) => {
    if (get().pageLocked()) return 'none';
    const d = get().diagram, sel = get().selection;
    const pickIds = get().connectPick;
    let ids: string[], hub: string | undefined = target;
    if (target && pickIds) ids = pickIds;
    else if (sel?.type === 'devices') ids = sel.ids;
    else return 'none';
    if (!hub) {
      const devs = d.devices.filter((x) => ids.includes(x.id));
      const gear = devs.filter((x) => !END_USER.has(x.kind));
      if (gear.length === 1) hub = gear[0].id;
      else if (gear.length === 0 && devs.length >= 1) { set({ connectPick: ids }); return 'pick'; }
      else return 'ambiguous';
    }
    const { links, result } = planConnect(d, hub, ids);
    set({ connectPick: null });
    if (links.length) {
      get().change((x) => ({ ...x, links: [...x.links, ...links] }));
      set({ selection: { type: 'devices', ids: [...new Set([hub, ...ids])] } });
    }
    return result;
  },
  setConnectPick: (connectPick) => set({ connectPick }),
  updateLink: (id, patch) => get().change((d) => {
    const moved = 'aPort' in patch || 'bPort' in patch;
    const devs = new Map(d.devices.map((x) => [x.id, x]));
    return { ...d, links: d.links.map((l) => (l.id !== id ? l : moved ? fitMedia({ ...l, ...patch }, devs) : { ...l, ...patch })) };
  }, true, typed(id, patch)),

  deleteSelection: () => {
    if (get().pageLocked()) return;
    const sel = get().selection;
    if (!sel) return;
    if (sel.type === 'bundle') { get().unbundle(sel.id); set({ selection: null }); return; }  // a second Delete must not take the switch
    if (sel.type === 'devices') {
      const d0 = get().diagram;
      const lk = lockedSet(d0);
      const gone = new Set(d0.devices.filter((x) => sel.ids.includes(x.id) && !lk.has(x.id)).map((x) => x.id));
      const its = selItems(sel);
      const goneIt = new Set((d0.items ?? []).filter((x) => its.includes(x.id) && !lk.has(x.id)).map((x) => x.id));
      if (!gone.size && !goneIt.size) return;
      get().change((d) => ({ ...d, devices: d.devices.filter((x) => !gone.has(x.id)), links: d.links.filter((l) => !gone.has(l.a) && !gone.has(l.b)), items: (d.items ?? []).filter((x) => !goneIt.has(x.id)) }));
      set({ selection: selOf(sel.ids.filter((x) => !gone.has(x)), its.filter((x) => !goneIt.has(x))), editing: null });
      return;
    }
    get().change((d) => (sel.type === 'connector' ? { ...d, connectors: (d.connectors ?? []).filter((c) => c.id !== sel.id) } : { ...d, links: d.links.filter((l) => l.id !== sel.id) }));
    set({ selection: null });
  },
  duplicateSelection: () => {
    if (get().pageLocked()) return;
    const part = partOf(get().diagram, get().selection);
    if (!part) return;
    pasteInto(part, 44, 44);
  },
  copySelection: () => {
    const part = partOf(get().diagram, get().selection);
    if (!part) return 0;
    clip = { part: JSON.parse(JSON.stringify(part)), n: 0 };
    return part.devices.length + part.items.length;
  },
  cutSelection: () => {
    if (get().pageLocked()) return 0;
    const n = get().copySelection();
    if (!n || !clip) return 0;
    // Cut takes everything it copied, contents of zones included.
    set({ selection: selOf(clip.part.devices.map((x) => x.id), clip.part.items.map((x) => x.id)) });
    get().deleteSelection();
    return n;
  },
  canPaste: () => !!clip,
  paste: (at) => {
    if (get().pageLocked() || !clip) return false;
    const { part } = clip;
    const b = partBounds(part);
    const g = get().diagram.gridSize / 2;
    const snapV = (v: number) => Math.round(v / g) * g;
    clip.n += 1;
    const dx = at ? snapV(at.x - (b.x0 + b.x1) / 2) : 44 * clip.n, dy = at ? snapV(at.y - (b.y0 + b.y1) / 2) : 44 * clip.n;
    pasteInto(part, dx, dy);
    return true;
  },
  updateVlans: (vlans) => get().change((d) => ({ ...d, vlans }), true, vlans.length === get().diagram.vlans.length ? 'vlans' : undefined),
  setDiagram: (diagram, clean = true) => get().loadProject(projectOf(diagram), clean),
  markSaved: () => set({ dirty: false }),
}));

/** Is the right-hand card unfolded? With nothing selected it waits to be asked. */
export const panelOpen = (s: { selection: unknown; projectOpen: boolean; propsCollapsed: boolean }) => (s.selection ? !s.propsCollapsed : s.projectOpen);
