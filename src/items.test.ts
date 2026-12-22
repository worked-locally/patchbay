import { beforeEach, describe, expect, it } from 'vitest';
import { emptyDiagram, selItems, useStore } from './store';
import { box, clearZones, collapseTargets, devRect, foldView, lockedSet, noteHeight, refitZones, wrapText, zoneAt, zoneContents, zoneMap, zonePath, ZONE_HEAD } from './model/items';
import { layout } from './geometry/layout';
import { PALETTES } from './model/theme';
import { parseProject, projectOf, serializeProject, pageDiagram } from './io/file';
import { arrange } from './geometry/arrange';
import netCore from '../samples/network-core.pby?raw';
import bigCampus from '../samples/big-campus.pby?raw';
import acme from '../samples/acme-multisite.pby?raw';
import branchKit from '../samples/branch-kit.pby?raw';
import zoneStress from '../samples/zone-stress.pby?raw';

const st = () => useStore.getState();

describe('zones, shapes and notes', () => {
  beforeEach(() => st().setDiagram(emptyDiagram()));

  it('saves items with the page and opens older files without any', () => {
    st().addDevice('switch', 100, 100);
    st().addItem({ type: 'zone', x: 0, y: 0, w: 400, h: 300, text: 'IDF-3', color: '#14B8A6' });
    st().addItem({ type: 'note', x: 20, y: 320, w: 200, h: 40, text: 'Patch panel B', size: 'l', bold: true });
    const p = st().project();
    const back = parseProject(serializeProject(p));
    expect(back.pages[0].items).toHaveLength(2);
    expect(back.pages[0].items![0]).toMatchObject({ type: 'zone', text: 'IDF-3' });
    // A v0.4 file: no items key at all.
    const old = JSON.parse(serializeProject(projectOf(emptyDiagram())));
    delete old.pages[0].items;
    expect(pageDiagram(parseProject(JSON.stringify(old)), parseProject(JSON.stringify(old)).pages[0]).items).toEqual([]);
    // Junk entries are dropped, good ones kept.
    old.pages[0].items = [{ id: 'z', type: 'zone', x: 0, y: 0, w: 10, h: 10 }, { id: 'bad', type: 'blob', x: 0, y: 0, w: 1, h: 1 }, { type: 'note' }];
    expect(parseProject(JSON.stringify(old)).pages[0].items!.map((x) => x.id)).toEqual(['z']);
  });

  it('a zone carries the devices and nested zones inside it, and names their location', () => {
    const inA = st().addDevice('switch', 100, 120);
    const inB = st().addDevice('ap', 300, 200);
    const out = st().addDevice('router', 900, 100);
    const site = st().addItem({ type: 'zone', x: 0, y: 0, w: 600, h: 400, text: 'HQ' });
    const closet = st().addItem({ type: 'zone', x: 220, y: 120, w: 200, h: 160, text: 'IDF-3' });
    const note = st().addItem({ type: 'note', x: 40, y: 300, w: 160, h: 40, text: 'hi' });
    const c = zoneContents(st().diagram, site);
    expect(c.devices.sort()).toEqual([inA, inB].sort());
    expect(c.items.sort()).toEqual([closet, note].sort());
    expect(c.devices).not.toContain(out);
    const dev = (id: string) => st().diagram.devices.find((x) => x.id === id)!;
    expect(zonePath(st().diagram, dev(inB))).toBe('HQ / IDF-3');
    expect(zonePath(st().diagram, dev(inA))).toBe('HQ');
    expect(zonePath(st().diagram, dev(out))).toBe('');
    expect(zoneAt(st().diagram, dev(inB))?.id).toBe(closet);
  });

  it('selects, groups, locks, duplicates and deletes items alongside devices', () => {
    const d1 = st().addDevice('switch', 0, 0);
    const z = st().addItem({ type: 'zone', x: -100, y: -100, w: 300, h: 300, text: 'A' });
    const sh = st().addItem({ type: 'shape', shape: 'circle', x: 400, y: 0, w: 100, h: 60 });
    // Circles and squares keep equal sides.
    expect(st().diagram.items!.find((x) => x.id === sh)).toMatchObject({ w: 100, h: 100 });
    st().selectAll();
    expect(selItems(st().selection).sort()).toEqual([z, sh].sort());
    st().group();
    const gids = new Set([...st().diagram.devices, ...st().diagram.items!].map((x) => x.groupId));
    expect(gids.size).toBe(1);
    st().duplicateSelection();
    expect(st().diagram.items).toHaveLength(4);
    expect(st().diagram.devices).toHaveLength(2);
    const copies = st().diagram.items!.slice(2);
    expect(copies[0].groupId).not.toBe(st().diagram.items![0].groupId);
    st().select({ type: 'devices', ids: [d1], items: [z] });
    st().toggleLock();
    st().deleteSelection();
    expect(st().diagram.items!.some((x) => x.id === z)).toBe(true);
    st().toggleLock();
    st().deleteSelection();
    expect(st().diagram.items!.some((x) => x.id === z)).toBe(false);
    expect(st().diagram.devices.some((x) => x.id === d1)).toBe(false);
    st().undo();
    expect(st().diagram.items!.some((x) => x.id === z)).toBe(true);
  });

  it('moves devices and items in one step and restacks shapes', () => {
    const a = st().addItem({ type: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100 });
    const b = st().addItem({ type: 'shape', shape: 'rect', x: 50, y: 50, w: 100, h: 100 });
    const dv = st().addDevice('switch', 10, 10);
    st().moveDevices({ [dv]: { x: 20, y: 20 } }, true, { [a]: { x: 5, y: 6 } });
    expect(st().diagram.items![0]).toMatchObject({ x: 5, y: 6 });
    expect(st().diagram.devices[0]).toMatchObject({ x: 20, y: 20 });
    st().select({ type: 'devices', ids: [], items: [a] });
    st().restack(1);
    expect(st().diagram.items!.map((x) => x.id)).toEqual([b, a]);
    st().restack('back');
    expect(st().diagram.items!.map((x) => x.id)).toEqual([a, b]);
  });

  it('a note grows with its text and an empty note disappears', () => {
    const lines = wrapText('core uplinks are on Te1/1/1 and Te1/1/2 behind patch panel B', 120, 15);
    expect(lines.length).toBeGreaterThan(2);
    const n = st().addItem({ type: 'note', x: 0, y: 0, w: 140, h: 40, text: 'short', size: 'm' });
    const h1 = box(st().diagram.items![0]).h;
    st().updateItem(n, { text: 'a much longer note that will need several lines to fit' });
    expect(noteHeight(st().diagram.items![0])).toBeGreaterThan(h1);
    const e = st().addItem({ type: 'note', x: 0, y: 200, w: 140, h: 40, text: '' });
    st().setEditing(e);
    st().setEditing(null);
    expect(st().diagram.items!.some((x) => x.id === e)).toBe(false);
  });
});

describe('tidy: WAN head', () => {
  it('puts the HQ router above the carrier cloud and the branches below it', () => {
    const p = parseProject(netCore);
    const page = p.pages.find((x) => /WAN/i.test(x.name))!;
    const d = pageDiagram(p, page);
    const pos = arrange(d);
    const at = (h: string) => { const dv = d.devices.find((x) => x.hostname === h)!; return pos[dv.id] ?? dv; };
    const hq = at('hq-wan-rtr-01'), cloud = at('mpls-carrier');
    expect(hq.y).toBeLessThan(cloud.y);
    expect(Math.abs(hq.x - cloud.x)).toBeLessThan(1);
    for (const b of ['br-a-rtr-01', 'br-b-rtr-01', 'br-c-rtr-01']) expect(at(b).y).toBeGreaterThan(cloud.y);
  });

  it('keeps an internet cloud above an edge router that leads on into the site', () => {
    const d = emptyDiagram();
    useStore.getState().setDiagram(d);
    const c = st().addDevice('cloud', 0, 400);
    const r = st().addDevice('router', 0, 0);
    const f = st().addDevice('firewall', 0, 200);
    st().addLink(c, r); st().addLink(r, f);
    const pos = arrange(st().diagram);
    const y = (id: string) => (pos[id] ?? st().diagram.devices.find((x) => x.id === id)!).y;
    expect(y(c)).toBeLessThan(y(r));
    expect(y(r)).toBeLessThan(y(f));
  });
});

describe('tidy: spine and leaf', () => {
  it('keeps both spines on the top row, above every leaf', () => {
    const p = parseProject(zoneStress);
    const page = p.pages.find((x) => /small print/i.test(x.name))!;
    const d = pageDiagram(p, page);
    const pos = arrange(d, [], zoneMap(d));
    const at = (h: string) => { const dv = d.devices.find((x) => x.hostname === h)!; return pos[dv.id] ?? dv; };
    const s1 = at('spine-01'), s2 = at('spine-02');
    expect(s2.y).toBe(s1.y);
    expect(Math.abs(s2.x - s1.x)).toBeGreaterThan(150);
    for (const dv of d.devices.filter((x) => x.hostname.startsWith('leaf-'))) expect(at(dv.hostname).y).toBeGreaterThan(s1.y);
  });
});

describe('tidy: zones stay clear', () => {
  const hit = (p: { x: number; y: number; w: number; h: number }, q: typeof p) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
  /** Every device that ends up on a zone it isn't in, after a whole-page Tidy. */
  const clashes = (raw: string, pageName: string) => {
    const p = parseProject(raw);
    const d = pageDiagram(p, p.pages.find((x) => x.name === pageName)!);
    const lk = lockedSet(d);
    const t = clearZones(d, arrange(d, [], zoneMap(d)), new Set(d.devices.filter((x) => !lk.has(x.id)).map((x) => x.id)), d.gridSize / 2);
    const boxes = refitZones(d, t, d.gridSize / 2);
    const out: string[] = [];
    for (const z of (d.items ?? []).filter((x) => x.type === 'zone')) {
      const mem = new Set(zoneContents(d, z.id).devices);
      for (const dv of d.devices) if (!mem.has(dv.id) && hit(devRect(t[dv.id] ?? dv), boxes[z.id] ?? box(z))) out.push(`${dv.hostname} on ${z.text}`);
    }
    return out;
  };
  it('keeps the spines off the data-center zone headers', () => expect(clashes(acme, 'DC racks (canvas)')).toEqual([]));
  it('keeps front and back office apart, with nothing on their headers', () => expect(clashes(branchKit, 'Branch')).toEqual([]));
});

describe('collapsing zones', () => {
  beforeEach(() => st().setDiagram(emptyDiagram()));

  /** HQ holding BLDG 1 above BLDG 2, a router in HQ itself feeding a switch in each building. */
  const campus = () => {
    const rtr = st().addDevice('router', 200, 80);
    const s1 = st().addDevice('switch', 120, 260), s2 = st().addDevice('switch', 280, 260);
    const s3 = st().addDevice('switch', 120, 480);
    st().addLink(rtr, s1); st().addLink(rtr, s2); st().addLink(s1, s2); st().addLink(rtr, s3);
    const hq = st().addItem({ type: 'zone', x: 0, y: 0, w: 500, h: 620, text: 'HQ' });
    const b1 = st().addItem({ type: 'zone', x: 22, y: 176, w: 440, h: 176, text: 'BLDG 1' });
    const b2 = st().addItem({ type: 'zone', x: 22, y: 396, w: 440, h: 176, text: 'BLDG 2' });
    return { rtr, s1, s2, s3, hq, b1, b2 };
  };

  it('the parent button folds every building; a building button folds just itself', () => {
    const z = campus();
    const items = () => st().diagram.items!;
    const hq = items().find((x) => x.id === z.hq)!;
    expect(collapseTargets(items(), hq)).toEqual({ ids: [z.b1, z.b2], collapsed: true });
    st().toggleZone(z.hq);
    expect(items().filter((x) => x.collapsed).map((x) => x.id).sort()).toEqual([z.b1, z.b2].sort());
    expect(items().find((x) => x.id === z.hq)!.collapsed).toBeFalsy();
    st().toggleZone(z.b2);
    expect(items().find((x) => x.id === z.b2)!.collapsed).toBeFalsy();
    st().toggleZone(z.hq);  // one still folded: fold them all
    expect(items().filter((x) => x.collapsed)).toHaveLength(2);
    st().toggleZone(z.hq);
    expect(items().filter((x) => x.collapsed)).toHaveLength(0);
  });

  it('folds display only: strips, accordion slide, parent shrinks, cables end at the strip and merge', () => {
    const z = campus();
    st().toggleZone(z.hq);
    const before = structuredClone(st().diagram);
    const fv = foldView(st().diagram);
    expect(st().diagram).toEqual(before);  // nothing stored moved
    const it = (id: string) => fv.diagram.items!.find((x) => x.id === id)!;
    expect(it(z.b1).h).toBe(ZONE_HEAD);
    expect(it(z.b2).h).toBe(ZONE_HEAD);
    expect(it(z.b2).y).toBeLessThan(396);  // slid up under the folded BLDG 1
    expect(it(z.b2).y).toBeGreaterThan(it(z.b1).y + ZONE_HEAD - 1);
    expect(it(z.hq).h).toBeLessThan(620);  // HQ shrinks to fit
    expect([...fv.folds.keys()].sort()).toEqual([z.s1, z.s2, z.s3].sort());
    expect(fv.counts.get(z.b1)).toBe(2);
    const v = layout(fv.diagram, { lens: 'physical', palette: PALETTES.light, folds: fv.folds });
    // rtr->s1 and rtr->s2 merge into one cable to BLDG 1; s1-s2 (inside) is gone; rtr->s3 goes to BLDG 2.
    expect(v.links).toHaveLength(2);
    expect(v.tags.length).toBe(0);
    expect(v.labels.map((x) => x.id)).toEqual([z.rtr]);
  });
});

describe('zone-aware Tidy', () => {
  it('keeps every device inside its zone and the branch zones apart', () => {
    const p = parseProject(netCore);
    const page = p.pages.find((x) => /WAN/i.test(x.name))!;
    const d = pageDiagram(p, page);
    expect(d.items!.filter((x) => x.type === 'zone').length).toBeGreaterThan(2);
    // Mess it up a little first (everything stays in its zone).
    const messy = { ...d, devices: d.devices.map((x, i) => ({ ...x, x: x.x + ((i * 7) % 5) * 6 - 12, y: x.y + ((i * 3) % 5) * 5 - 10 })) };
    const zones0 = new Map(messy.items!.filter((x) => x.type === 'zone').map((z) => [z.id, zoneContents(messy, z.id).devices]));
    const pos = arrange(messy, [], zoneMap(messy));
    const boxes = refitZones(messy, pos);
    const at = (id: string) => pos[id] ?? messy.devices.find((x) => x.id === id)!;
    const zs = [...zones0.keys()].map((id) => ({ id, ...(boxes[id] ?? messy.items!.find((x) => x.id === id)!) }));
    for (const z of zs) for (const dev of zones0.get(z.id)!) {
      const q = at(dev);
      const ok = q.x > z.x && q.x < z.x + z.w && q.y > z.y && q.y < z.y + z.h;
      expect(ok).toBe(true);
    }
    for (const a of zs) for (const b of zs) if (a.id < b.id) {
      const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect(hit).toBe(false);
    }
  });
});

describe('v0.5.2: nesting, locks, copy and paste', () => {
  beforeEach(() => st().setDiagram(emptyDiagram()));
  const item = (id: string) => st().diagram.items!.find((x) => x.id === id)!;
  const dev = (id: string) => st().diagram.devices.find((x) => x.id === id)!;

  it('pushes a sub-zone dropped on the parent strip down below it, and grows the parent', () => {
    const hq = st().addItem({ type: 'zone', x: 0, y: 0, w: 440, h: 330, text: 'HQ' });
    const b1 = st().addItem({ type: 'zone', x: 22, y: 11, w: 220, h: 154, text: 'BLDG 1' });
    st().settleMoved([], [b1]);
    expect(item(b1).y).toBeGreaterThanOrEqual(item(hq).y + ZONE_HEAD + 11);
    // Dragged past the right edge: HQ grows to hold it, never shrinks.
    st().moveDevices({}, false, { [b1]: { x: 330, y: 66 } });
    st().settleMoved([], [b1]);
    const h = item(hq);
    expect(h.x + h.w).toBeGreaterThanOrEqual(330 + 220 + 11);
    expect(h.x).toBe(0);
  });

  it('a device dropped on a zone strip slides under it; growth passes up to the grandparent', () => {
    const hq = st().addItem({ type: 'zone', x: 0, y: 0, w: 660, h: 440, text: 'HQ' });
    const b1 = st().addItem({ type: 'zone', x: 22, y: 55, w: 330, h: 220, text: 'BLDG 1' });
    const sw = st().addDevice('switch', 110, 66);
    st().settleMoved([sw], []);
    expect(dev(sw).y - 28).toBeGreaterThanOrEqual(item(b1).y + ZONE_HEAD + 11);
    // A device near BLDG 1's bottom-right pushes BLDG 1 out, and BLDG 1 pushes HQ.
    st().moveDevices({ [sw]: { x: 330, y: 420 } }, false);
    st().settleMoved([sw], []);
    expect(item(b1).h).toBe(220); // its center left BLDG 1: it now belongs to HQ
    expect(item(hq).y + item(hq).h).toBeGreaterThanOrEqual(420 + 62 + 11);
  });

  it('a locked parent does not grow; the child is nudged back inside', () => {
    const hq = st().addItem({ type: 'zone', x: 0, y: 0, w: 440, h: 330, text: 'HQ', locked: true });
    const n = st().addItem({ type: 'note', x: 330, y: 88, w: 176, h: 40, text: 'hello' });
    st().settleMoved([], [n]);
    expect(item(hq).w).toBe(440);
    expect(box(item(n)).x + box(item(n)).w).toBeLessThanOrEqual(440);
  });

  it('a locked zone freezes its contents: no move, no delete, no rename', () => {
    const z = st().addItem({ type: 'zone', x: 0, y: 0, w: 440, h: 330, text: 'HQ' });
    const sw = st().addDevice('switch', 110, 110);
    st().select({ type: 'devices', ids: [], items: [z] });
    st().toggleLock();
    expect(lockedSet(st().diagram).has(sw)).toBe(true);
    st().moveDevices({ [sw]: { x: 500, y: 500 } }, false);
    expect(dev(sw).x).toBe(110);
    st().select({ type: 'devices', ids: [sw] });
    st().deleteSelection();
    expect(st().diagram.devices).toHaveLength(1);
    // Collapse still works.
    st().toggleZone(z);
    expect(item(z).collapsed).toBe(true);
  });

  it('Ctrl+D on a zone brings its devices, the cable between them and nested zones', () => {
    const z = st().addItem({ type: 'zone', x: 0, y: 0, w: 660, h: 440, text: 'Branch A' });
    st().addItem({ type: 'zone', x: 22, y: 55, w: 300, h: 200, text: 'IDF' });
    const a = st().addDevice('router', 110, 110), b = st().addDevice('switch', 110, 330);
    st().addLink(a, b);
    st().select({ type: 'devices', ids: [], items: [z] });
    st().duplicateSelection();
    const d = st().diagram;
    expect(d.devices).toHaveLength(4);
    expect(d.links).toHaveLength(2);
    expect(d.items).toHaveLength(4);
    expect(new Set(d.devices.map((x) => x.hostname)).size).toBe(4);
  });

  it('copy, then paste at a point on another page', () => {
    const z = st().addItem({ type: 'zone', x: 0, y: 0, w: 440, h: 330, text: 'IDF' });
    st().addDevice('switch', 110, 110);
    st().select({ type: 'devices', ids: [], items: [z] });
    expect(st().copySelection()).toBe(2);
    st().addPage();
    expect(st().paste({ x: 1000, y: 1000 })).toBe(true);
    const d = st().diagram;
    expect(d.devices).toHaveLength(1);
    const pz = d.items![0];
    expect(Math.abs(pz.x + pz.w / 2 - 1000)).toBeLessThan(40);
    // Cut removes the zone and what is inside.
    st().selectAll();
    st().cutSelection();
    expect(st().diagram.devices).toHaveLength(0);
    expect(st().diagram.items).toHaveLength(0);
  });

  it('Physical: port tags never sit on a device name or a zone strip', () => {
    for (const page of parseProject(netCore).pages) {
      const d = pageDiagram(parseProject(netCore), page);
      const v = layout(d, { lens: 'physical', palette: PALETTES.light, selectedLink: null, expanded: [], highlightVlan: null });
      const strips = (d.items ?? []).filter((z) => z.type === 'zone').map((z) => ({ x: z.x, y: z.y, w: z.w, h: ZONE_HEAD }));
      const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      const bad = v.tags.filter((t) => [...v.labels, ...strips].some((l) => hit({ x: t.x, y: t.y, w: t.w, h: 20 }, l)));
      expect(bad.map((t) => `${page.name}: ${t.text}`)).toEqual([]);
    }
  });
});

describe('v0.5.3: port tags stay with their owner', () => {
  beforeEach(() => st().setDiagram(emptyDiagram()));
  it('Site B: a crowded switch-port tag stays on its own drop, not beside the far switch', () => {
    // A reported case: a-rtr and a-sw1 in BLDG 1, a-sw2 in BLDG 2 below; a-sw1 -> a-sw2 runs under a-rtr.
    st().addItem({ type: 'zone', x: 16, y: 12, w: 420, h: 420, text: 'Site B' });
    st().addItem({ type: 'zone', x: 28, y: 48, w: 392, h: 184, text: 'BLDG 1' });
    st().addItem({ type: 'zone', x: 28, y: 244, w: 392, h: 160, text: 'BLDG 2' });
    const rtr = st().addDevice('router', 102, 146), s1 = st().addDevice('switch', 348, 146), s2 = st().addDevice('switch', 102, 336);
    const isp = st().addDevice('router', -150, 146);
    st().addLink(isp, rtr);
    st().addLink(rtr, s1);
    const l = st().addLink(s1, s2)!;
    const d = { ...st().diagram, devices: st().diagram.devices.map((x) => ({ ...x, label: { slot: 'bottom' as const } })) };
    const link = d.links.find((x) => x.id === l)!;
    const portA = link.a === s1 ? link.aPort : link.bPort, portB = link.a === s1 ? link.bPort : link.aPort;
    const v = layout(d, { lens: 'physical', palette: PALETTES.light, selectedLink: null, expanded: [], highlightVlan: null });
    const mid = (t: { x: number; y: number; w: number }) => ({ x: t.x + t.w / 2, y: t.y + 10 });
    const tA = v.tags.find((t) => t.text === portA)!, tB = v.tags.filter((t) => t.text === portB).pop()!;
    expect(tA).toBeTruthy();
    // a-sw1's tag sits on (or just beside) the drop into a-sw2, above a-sw2's own tag, never off to the side by a-sw2.
    expect(Math.abs(mid(tA).x - 102)).toBeLessThanOrEqual(tA.w / 2 + 6 + tA.w / 2 + 1);
    expect(mid(tA).y).toBeLessThan(mid(tB).y);
  });
});

describe('v0.5.3: every Physical tag hugs its own cable', () => {
  const segDist = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L));
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  };
  it('no tag drifts more than one step off its cable on any sample page', () => {
    const bad: string[] = [];
    for (const src of [netCore, bigCampus, acme, branchKit, zoneStress]) {
      const p = parseProject(src);
      for (const page of p.pages) {
        const d = pageDiagram(p, page);
        const v = layout(d, { lens: 'physical', palette: PALETTES.light, selectedLink: null, expanded: [], highlightVlan: null });
        for (const t of v.tags) {
          const lk = v.links.find((x) => x.id === t.link);
          if (!lk) continue;
          const c = { x: t.x + t.w / 2, y: t.y + 10 };
          let m = Infinity;
          for (let i = 1; i < lk.pts.length; i++) m = Math.min(m, segDist(c, lk.pts[i - 1], lk.pts[i]));
          if (m > t.w / 2 + 16) bad.push(`${page.name}: ${t.text} ${m.toFixed(0)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
