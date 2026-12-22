import { liveConnectors, readConnectors } from '../model/connectors';
import { cleanPaper } from '../model/paper';
import { CABLES, KINDS, MAX_STACK, SPEEDS } from '../model/catalog';
import { cleanOverlays, TOPOS, TUNNELS } from '../model/tunnels';
import type { AutoBundle, CableStyle, Diagram, Item, Overlay, PageData, ProjectFile } from '../model/types';
import { autoRoute } from '../geometry/cable';

const CABLE_STYLES: CableStyle[] = ['auto', 'curved', 'orth'];

export const DEFAULT_AUTO: AutoBundle = { on: false, at: 5 };

/** Validate and normalise a parsed .pby (or older .patchbay) file (v1 single diagram or v2 project). Throws with a readable message. */
const ITEM_TYPES = ['zone', 'shape', 'note'];
/** Keep only well-formed zones, shapes and notes (files from before v0.5 have none). */
function cleanItems(raw: unknown): Item[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((it): it is Item => !!it && typeof it === 'object' && typeof it.id === 'string' && ITEM_TYPES.includes(it.type)
    && ['x', 'y', 'w', 'h'].every((k) => Number.isFinite(it[k])) && it.w > 0 && it.h > 0);
}

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number) => (Number.isFinite(v) ? (v as number) : fallback);
const BACKGROUNDS = ['dots', 'grid', 'blueprint', 'plain'];

/** A hand-edited or damaged file must not take the app down: fill in what is missing, drop what can't be drawn. */
function cleanDevices(raw: PageData['devices']): PageData['devices'] {
  return raw.filter((d) => obj(d) && typeof d.id === 'string').map((d) => ({
    ...d, kind: d.kind in KINDS || (d.kind as string) === 'patch' ? d.kind : 'endpoint', x: num(d.x, 0), y: num(d.y, 0), hostname: str(d.hostname), ip: str(d.ip),
    ...(d.stack !== undefined ? { stack: Math.min(MAX_STACK, Math.max(1, Math.round(num(d.stack, 1)))) } : {}),
  }));
}
function cleanLinks(raw: PageData['links']): PageData['links'] {
  return raw.filter((l) => obj(l) && typeof l.id === 'string').map((l) => ({
    ...l, aPort: str(l.aPort), bPort: str(l.bPort),
    mode: l.mode === 'trunk' || l.mode === 'routed' ? l.mode : 'access',
    vlans: Array.isArray(l.vlans) ? l.vlans.filter((v) => Number.isFinite(v)) : [],
    cable: l.cable in CABLES ? l.cable : 'copper', speed: l.speed in SPEEDS ? l.speed : '1g',
  }));
}

/** 0.10.0 dropped the patch panel. One in an older file opens as an L2 switch with its name, ports and cables. */
function retirePatchPanels(devices: PageData['devices']): PageData['devices'] {
  return devices.map((d) => ((d.kind as string) === 'patch' ? { ...d, kind: 'switch' as const, ports: d.ports ?? { copper: 24, sfp: 0, sfpPlus: 0, qsfp: 0 } } : d));
}

/** Keep only well-formed overlays (files from before v0.6 have none). */
function readOverlays(raw: unknown): Overlay[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((o): o is Overlay => !!o && typeof o === 'object' && typeof o.id === 'string' && o.type in TUNNELS && o.topo in TOPOS)
    .map((o) => ({ ...o, name: typeof o.name === 'string' ? o.name : TUNNELS[o.type].label, via: o.via && typeof o.via === 'object' ? o.via : {} }));
}

const validView = (v: unknown): v is PageData['view'] => !!v && typeof v === 'object' && ['x', 'y', 'zoom'].every((k) => Number.isFinite((v as Record<string, number>)[k])) && (v as { zoom: number }).zoom > 0;

export function parseProject(text: string): ProjectFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const r = raw as Record<string, unknown>;
  if (!r || typeof r !== 'object') throw new Error('This is not a Patchbay file.');
  const legacy = !CABLE_STYLES.includes(r.cableStyle as CableStyle);
  const cleanPage = (p: Partial<PageData>, i: number): PageData => {
    if (!Array.isArray(p.devices) || !Array.isArray(p.links)) throw new Error('This is not a Patchbay file.');
    const devices = retirePatchPanels(cleanDevices(p.devices));
    const ids = new Set(devices.map((x) => x.id));
    const known = readOverlays(p.overlays), oids = new Set(known.map((o) => o.id));
    // A tunnel whose overlay is missing can't be drawn or edited as one, so it is dropped with it.
    const links = cleanLinks(p.links).filter((l) => ids.has(l.a) && ids.has(l.b) && (!l.tunnel || oids.has(l.tunnel)));
    const overlays = cleanOverlays({ devices: devices, links, overlays: known }).overlays ?? [];
    const lids = new Set(links.map((l) => l.id));
    const bundles = (Array.isArray(p.bundles) ? p.bundles : [])
      .filter((b) => obj(b) && Array.isArray(b.links))
      .map((b) => ({ ...b, links: b.links.filter((x) => lids.has(x)) }))
      .filter((b) => ids.has(b.hub) && b.links.length > 1);
    // Files from before the project cable style stored a route on every link. 'curved' was the old default and a
    // tidied 'orth' matches Auto, so those now follow the project; anything else stays as a per-link override.
    if (legacy) {
      const kind = new Map(devices.map((x) => [x.id, x.kind]));
      for (let i = 0; i < links.length; i++) {
        const l = links[i];
        if (l.route === 'curved' || (l.route === 'orth' && autoRoute(kind.get(l.a), kind.get(l.b)) === 'orth')) {
          const { route: _r, ...rest } = l;
          links[i] = rest;
        }
      }
    }
    const connectors = liveConnectors(readConnectors(p.connectors), devices, cleanItems(p.items));
    return { ...(connectors.length ? { connectors } : {}), id: typeof p.id === 'string' ? p.id : `page_${i + 1}`, name: typeof p.name === 'string' ? p.name : `Page ${i + 1}`, devices: devices, links, bundles, ...(cleanItems(p.items).length ? { items: cleanItems(p.items) } : {}), ...(overlays.length ? { overlays } : {}), ...(p.locked ? { locked: true } : {}), ...(validView(p.view) ? { view: p.view } : {}), ...(cleanPaper(p.paper) ? { paper: cleanPaper(p.paper) } : {}) };
  };
  const common = {
    name: typeof r.name === 'string' ? r.name : 'Untitled',
    vlans: Array.isArray(r.vlans) ? (r.vlans as ProjectFile['vlans']).filter((v) => obj(v) && Number.isFinite(v.id)) : [],
    background: BACKGROUNDS.includes(r.background as string) ? (r.background as ProjectFile['background']) : 'dots',
    gridSize: Math.min(64, Math.max(8, num(r.gridSize, 22))),
    autoBundle: (r.autoBundle as AutoBundle) ?? { ...DEFAULT_AUTO },
    ...(r.canvasColors && typeof r.canvasColors === 'object' ? { canvasColors: r.canvasColors as ProjectFile['canvasColors'] } : {}),
    cableStyle: legacy ? 'auto' : (r.cableStyle as CableStyle),
    ...(r.tunnelIps === false ? { tunnelIps: false } : {}),
    ...(typeof r.perfMode === 'boolean' ? { perfMode: r.perfMode } : {}),
  };
  if (r.version === 1) {
    // A v0.1/v0.2 file opens as a one-page project.
    return { version: 2, ...common, pages: [cleanPage({ ...(r as Partial<PageData>), id: 'page_1', name: 'Page 1' }, 0)] };
  }
  if (r.version === 2 && Array.isArray(r.pages) && r.pages.length) {
    const pages = (r.pages as Partial<PageData>[]).map(cleanPage);
    const active = typeof r.activePage === 'string' && pages.some((p) => p.id === r.activePage) ? r.activePage : pages[0].id;
    return { version: 2, ...common, activePage: active, pages };
  }
  throw new Error('This is not a Patchbay file.');
}

export const serializeProject = (p: ProjectFile) => JSON.stringify(p, null, 2) + '\n';

/** The working diagram for one page: page content plus the project-wide settings. */
export function pageDiagram(p: ProjectFile, page: PageData): Diagram {
  return { version: 1, name: p.name, vlans: p.vlans, background: p.background, gridSize: p.gridSize, autoBundle: p.autoBundle, canvasColors: p.canvasColors, cableStyle: p.cableStyle ?? 'auto', devices: page.devices, links: page.links, bundles: page.bundles, items: page.items ?? [], overlays: page.overlays ?? [], connectors: page.connectors ?? [], ...(p.tunnelIps === false ? { tunnelIps: false } : {}), ...(p.perfMode !== undefined ? { perfMode: p.perfMode } : {}), ...(page.paper ? { paper: page.paper } : {}) };
}

/** Wrap one diagram as a one-page project. */
export function projectOf(d: Diagram, pageName = 'Page 1', id = 'page_1'): ProjectFile {
  return {
    version: 2, name: d.name, vlans: d.vlans, background: d.background, gridSize: d.gridSize, autoBundle: d.autoBundle ?? { ...DEFAULT_AUTO },
    ...(d.canvasColors ? { canvasColors: d.canvasColors } : {}),
    cableStyle: d.cableStyle ?? 'auto',
    ...(d.tunnelIps === false ? { tunnelIps: false } : {}),
    ...(d.perfMode !== undefined ? { perfMode: d.perfMode } : {}),
    activePage: id, pages: [{ id, name: pageName, devices: d.devices, links: d.links, bundles: d.bundles ?? [], ...(d.items?.length ? { items: d.items } : {}), ...(d.overlays?.length ? { overlays: d.overlays } : {}), ...(d.connectors?.length ? { connectors: d.connectors } : {}), ...(d.paper ? { paper: d.paper } : {}) }],
  };
}

type Handle = { name: string; createWritable: () => Promise<{ write: (s: string | Blob) => Promise<void>; close: () => Promise<void> }>; getFile: () => Promise<File> };
let current: Handle | null = null;

const pickerTypes = [{ description: 'Patchbay project', accept: { 'application/json': ['.pby', '.patchbay'] } }];
export const EXT = '.pby';
const w = (typeof window === "undefined" ? {} : window) as unknown as {
  showSaveFilePicker?: (o: object) => Promise<Handle>;
  showOpenFilePicker?: (o: object) => Promise<Handle[]>;
};

export function download(name: string, data: Blob) {
  const url = URL.createObjectURL(data);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveProject(d: ProjectFile, saveAs = false): Promise<string | null> {
  const text = serializeProject(d);
  const fname = (d.name || 'project').replace(/[^\w.-]+/g, '-') + EXT;
  if (w.showSaveFilePicker) {
    try {
      if (!current || saveAs) current = await w.showSaveFilePicker({ suggestedName: fname, types: pickerTypes });
      const out = await current.createWritable();
      await out.write(text);
      await out.close();
      return current.name;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null;
      throw e;
    }
  }
  download(fname, new Blob([text], { type: 'application/json' }));
  return fname;
}

/** `keep` is asked once the file has parsed: saying no leaves the current project and its save target alone. */
export async function openProject(keep: () => boolean = () => true): Promise<ProjectFile | null> {
  if (w.showOpenFilePicker) {
    try {
      const [h] = await w.showOpenFilePicker({ types: pickerTypes });
      const project = parseProject(await (await h.getFile()).text());
      if (!keep()) return null;
      current = h;
      return project;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null;
      throw e;
    }
  }
  return new Promise((resolve, reject) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.pby,.patchbay,application/json' });
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      try { const project = parseProject(await f.text()); resolve(keep() ? project : null); } catch (err) { reject(err); }
    };
    input.click();
  });
}

export function forgetHandle() { current = null; }

// ---- autosave (IndexedDB) ----
const DB = 'patchbay', STORE = 'autosave', KEY = 'current';
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function autosave(d: ProjectFile) {
  const conn = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = conn.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(serializeProject(d), KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
export async function restore(): Promise<ProjectFile | null> {
  try {
    const conn = await db();
    const text = await new Promise<string | undefined>((resolve, reject) => {
      const req = conn.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result as string | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!text) return null;
    try { return parseProject(text); }
    catch (e) {
      conn.transaction(STORE, 'readwrite').objectStore(STORE).put(text, 'rescue');
      throw e;
    }
  } catch {
    return null;
  }
}
