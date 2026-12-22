import { beforeEach, describe, expect, it } from 'vitest';
import { bumpName, emptyDiagram, useStore } from './store';
import { effectiveBundles } from './geometry/bundles';
import { arrange } from './geometry/arrange';
import { autoRoute, linkRoute } from './geometry/cable';
import { parseProject, serializeProject } from './io/file';

const st = () => useStore.getState();

describe('store', () => {
  beforeEach(() => st().setDiagram(emptyDiagram()));

  it('wires a phone: SW to the switch with a voice VLAN, PC to the computer in the data VLAN', () => {
    const sw = st().addDevice('switch', 0, 0);
    const ph = st().addDevice('phone', 0, 200);
    const pc = st().addDevice('endpoint', 0, 400);
    const up = st().addLink(sw, ph)!;
    st().updateLink(up, { vlans: [30] });
    const down = st().addLink(ph, pc)!;
    const links = st().diagram.links;
    const u = links.find((l) => l.id === up)!, dn = links.find((l) => l.id === down)!;
    expect(u.bPort).toBe('SW');
    expect(u.voiceVlan).toBe(20);
    expect(dn.aPort).toBe('PC');
    expect(dn.vlans).toEqual([30]);
  });

  it('lets one carrier cloud take a handoff for every branch', () => {
    const cloud = st().addDevice('cloud', 0, 0);
    const ids = [0, 1, 2, 3, 4].map((i) => st().addLink(cloud, st().addDevice('router', i * 200, 300)));
    expect(ids.every(Boolean)).toBe(true);
    const ports = st().diagram.links.map((l) => (l.a === cloud ? l.aPort : l.bPort));
    expect(ports).toEqual(['Handoff', 'Handoff 2', 'Handoff 3', 'Handoff 4', 'Handoff 5']);
  });

  it('moves, duplicates and deletes a multi-selection as one group', () => {
    const a = st().addDevice('switch', 0, 0);
    const b = st().addDevice('ap', 0, 200);
    st().addLink(a, b);
    st().selectAll();
    st().checkpoint();
    st().moveDevices({ [a]: { x: 100, y: 0 }, [b]: { x: 100, y: 200 } });
    expect(st().diagram.devices.map((d) => d.x)).toEqual([100, 100]);
    st().undo();
    expect(st().diagram.devices.map((d) => d.x)).toEqual([0, 0]);
    st().selectAll();
    st().duplicateSelection();
    expect(st().diagram.devices).toHaveLength(4);
    expect(st().diagram.links).toHaveLength(2);
    st().selectAll();
    st().deleteSelection();
    expect(st().diagram.devices).toHaveLength(0);
    expect(st().diagram.links).toHaveLength(0);
  });

  it('bumps names for copies: numbers count up, group copies move to the next letter', () => {
    expect(bumpName('sw-01', new Set(['sw-01']))).toBe('sw-02');
    expect(bumpName('sw-01', new Set(['sw-01', 'sw-02']))).toBe('sw-03');
    expect(bumpName('branch-a-rtr', new Set(), true)).toBe('branch-b-rtr');
    expect(bumpName('branch-a-sw-01', new Set(), true)).toBe('branch-b-sw-01');
    expect(bumpName('core', new Set())).toBe('core-2');
  });

  it('groups, locks and duplicates a branch as a template', () => {
    const r = st().addDevice('router', 0, 0);
    const sw = st().addDevice('switch', 0, 200);
    st().updateDevice(r, { hostname: 'branch-a-rtr', ip: '10.1.0.1' });
    st().updateDevice(sw, { hostname: 'branch-a-sw-01', ip: '10.1.0.2' });
    st().addLink(r, sw);
    st().select({ type: 'devices', ids: [r, sw] });
    st().group();
    const gid = st().diagram.devices[0].groupId;
    expect(gid).toBeTruthy();
    expect(st().diagram.devices[1].groupId).toBe(gid);
    st().duplicateSelection();
    const copies = st().diagram.devices.slice(2);
    expect(copies.map((x) => x.hostname)).toEqual(['branch-b-rtr', 'branch-b-sw-01']);
    expect(copies.every((x) => x.ip === '' && x.groupId && x.groupId !== gid)).toBe(true);
    expect(st().diagram.links).toHaveLength(2);
    // Locked devices don't move and survive Delete.
    st().select({ type: 'devices', ids: [r] });
    st().toggleLock();
    st().moveDevices({ [r]: { x: 500, y: 500 } });
    expect(st().diagram.devices[0].x).toBe(0);
    st().deleteSelection();
    expect(st().diagram.devices.some((x) => x.id === r)).toBe(true);
    st().select({ type: 'devices', ids: [r, sw] });
    st().ungroup();
    expect(st().diagram.devices[0].groupId).toBeUndefined();
  });

  it('bundles links that share a switch and unbundles them', () => {
    const sw = st().addDevice('switch', 0, 0);
    const pcs = [0, 1, 2].map((i) => st().addDevice('endpoint', i * 100, 300));
    pcs.forEach((p) => st().addLink(sw, p));
    st().select({ type: 'devices', ids: pcs });
    expect(st().bundleSelection()).toBe('bundled');
    const b = st().diagram.bundles![0];
    expect(b.hub).toBe(sw);
    expect(b.links).toHaveLength(3);
    expect(st().selection).toEqual({ type: 'bundle', id: b.id });
    st().unbundle(b.id);
    expect(st().diagram.bundles).toHaveLength(0);
    // Ctrl+B toggles: the same devices bundle, then unbundle.
    st().select({ type: 'devices', ids: pcs });
    expect(st().bundleSelection()).toBe('bundled');
    st().select({ type: 'devices', ids: pcs });
    expect(st().bundleSelection()).toBe('unbundled');
    expect(st().diagram.bundles).toHaveLength(0);
    // Only the switch selected: its downlinks bundle, the uplink stays out.
    const core = st().addDevice('l3', 0, -300);
    st().addLink(core, sw);
    st().select({ type: 'devices', ids: [sw] });
    expect(st().bundleSelection()).toBe('bundled');
    const only = st().diagram.bundles![0];
    expect(only.links).toHaveLength(3);
    expect(st().diagram.links.filter((l) => only.links.includes(l.id)).every((l) => l.a !== core && l.b !== core)).toBe(true);
  });

  it('Ctrl+B toggles in one press with auto-bundle on', () => {
    const sw = st().addDevice('switch', 0, 0);
    const pcs = [0, 1, 2, 3, 4, 5].map((i) => st().addDevice('endpoint', i * 100, 300));
    pcs.forEach((p) => st().addLink(sw, p));
    st().change((d) => ({ ...d, autoBundle: { on: true, at: 5 } }));
    const looms = () => effectiveBundles(st().diagram).length;
    expect(looms()).toBe(1);
    st().select({ type: 'devices', ids: [sw] });
    expect(st().bundleSelection()).toBe('unbundled');
    expect(looms()).toBe(0);
    expect(st().bundleSelection()).toBe('bundled');
    expect(looms()).toBe(1);
    // One press undoes it: the automatic loom must not grab the freed links back.
    expect(st().bundleSelection()).toBe('unbundled');
    expect(looms()).toBe(0);
    expect(st().selection).toEqual({ type: 'devices', ids: [sw] });
    expect(st().bundleSelection()).toBe('bundled');
    expect(looms()).toBe(1);
  });

  it('connects many end devices to one switch in one undo step', () => {
    const sw = st().addDevice('switch', 0, 0);
    const pcs = [300, 0, 150].map((x) => st().addDevice('endpoint', x, 300));
    const ph = st().addDevice('phone', 450, 300);
    const wiredPc = st().addDevice('endpoint', 450, 450);
    st().addLink(ph, wiredPc);
    const before = st().diagram.links.length;
    st().select({ type: 'devices', ids: [sw, ...pcs, ph, wiredPc] });
    const r = st().connectMany();
    if (typeof r === 'string') throw new Error(r);
    expect(r.made).toBe(4);
    expect(r.skipped).toBe(1);
    const links = st().diagram.links.slice(before);
    // Ports go left to right: the PC at x=0 gets the first port.
    expect(links[0].b).toBe(pcs[1]);
    expect(links.map((l) => l.aPort)).toEqual(['Gi1/0/1', 'Gi1/0/2', 'Gi1/0/3', 'Gi1/0/4']);
    const phoneLink = links.find((l) => l.b === ph)!;
    expect(phoneLink.bPort).toBe('SW');
    expect(phoneLink.voiceVlan).toBeTruthy();
    st().undo();
    expect(st().diagram.links.length).toBe(before);
    // Only end devices selected: wait for a click on the hub.
    st().select({ type: 'devices', ids: pcs });
    expect(st().connectMany()).toBe('pick');
    expect(st().connectPick).toEqual(pcs);
    const r2 = st().connectMany(sw);
    expect(typeof r2 === 'object' && r2.made).toBe(3);
    expect(st().connectPick).toBeNull();
  });

  it('chains loose PCs behind phones before wiring the rest to the switch', () => {
    const sw = st().addDevice('switch', 0, 0);
    const p1 = st().addDevice('phone', 0, 300), p2 = st().addDevice('phone', 400, 300);
    const pcA = st().addDevice('endpoint', 20, 420), pcB = st().addDevice('endpoint', 380, 420), pcC = st().addDevice('endpoint', 800, 420);
    st().updateLink(st().addLink(sw, st().addDevice('endpoint', -500, 0))!, {});
    st().select({ type: 'devices', ids: [sw, p1, p2, pcA, pcB, pcC] });
    const r = st().connectMany();
    if (typeof r === 'string') throw new Error(r);
    expect(r.chained).toBe(2);
    const L = st().diagram.links;
    const has = (a: string, b: string) => L.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
    expect(has(p1, pcA)).toBe(true);
    expect(has(p2, pcB)).toBe(true);
    expect(has(sw, pcC)).toBe(true);
    expect(has(sw, pcA)).toBe(false);
    // The chained PC rides in its phone's data VLAN on the phone's PC port.
    const ch = L.find((l) => (l.a === p1 && l.b === pcA))!;
    expect(ch.aPort).toBe('PC');
  });

  it('tidies a messy switch into a tree, PCs under their phones', () => {
    const rtr = st().addDevice('router', 500, 900);
    const sw = st().addDevice('switch', 40, 40);
    const ph = st().addDevice('phone', 900, 10);
    const pc = st().addDevice('endpoint', -300, 600);
    const cams = [0, 1].map((i) => st().addDevice('camera', i * 37, 700));
    st().addLink(rtr, sw); st().addLink(sw, ph); st().addLink(ph, pc);
    cams.forEach((c) => st().addLink(sw, c));
    const pos = arrange(st().diagram);
    const at = (id: string) => pos[id] ?? st().diagram.devices.find((x) => x.id === id)!;
    // The router keeps its place and everything hangs below it.
    expect(pos[rtr]).toBeUndefined();
    expect(at(sw).y).toBeGreaterThan(at(rtr).y);
    expect(at(sw).x).toBe(at(rtr).x);
    expect(at(ph).y).toBeGreaterThan(at(sw).y);
    expect(at(pc).y).toBeGreaterThan(at(ph).y);
    expect(at(pc).x).toBe(at(ph).x);
    // Compact cluster in switch-port order (phone on port 2, cameras on 3 and 4), centered under the switch.
    expect(at(ph).x).toBeLessThan(at(cams[0]).x);
    expect(at(cams[0]).x).toBeLessThan(at(cams[1]).x);
    expect(Math.abs((at(ph).x + at(cams[1]).x) / 2 - at(sw).x)).toBeLessThanOrEqual(11);
    expect(cams.every((c) => at(c).y > at(sw).y && Math.abs(at(c).x - at(sw).x) < 400)).toBe(true);
    const spots = st().diagram.devices.map((x) => `${at(x.id).x},${at(x.id).y}`);
    expect(new Set(spots).size).toBe(spots.length);
    // Tidying only the end devices gathers them under their (unselected) switch, which stays put.
    const pos3 = arrange(st().diagram, [ph, pc, ...cams]);
    expect(pos3[sw]).toBeUndefined();
    const sw0 = st().diagram.devices.find((x) => x.id === sw)!;
    expect(Math.abs((pos3[ph].x + pos3[cams[1]].x) / 2 - sw0.x)).toBeLessThanOrEqual(11);
    expect(pos3[ph].y).toBeGreaterThan(sw0.y);
    // A locked switch stays put and the tree moves to meet it.
    st().updateDevice(sw, { locked: true });
    const pos2 = arrange(st().diagram);
    expect(pos2[sw]).toBeUndefined();
    expect(pos2[rtr].y).toBeLessThan(40);
  });

  it('locks a page against edits and keeps the lock in the file', () => {
    const a = st().addDevice('switch', 0, 0);
    st().togglePageLock(st().pageId);
    expect(st().pageLocked()).toBe(true);
    expect(st().addDevice('endpoint', 0, 200)).toBe('');
    st().moveDevices({ [a]: { x: 500, y: 500 } });
    expect(st().diagram.devices[0].x).toBe(0);
    st().select({ type: 'devices', ids: [a] });
    st().deleteSelection();
    expect(st().diagram.devices).toHaveLength(1);
    const file = st().project();
    expect(file.pages[0].locked).toBe(true);
    st().loadProject(file);
    expect(st().pageLocked()).toBe(true);
    st().togglePageLock(st().pageId);
    expect(st().addDevice('endpoint', 0, 200)).not.toBe('');
  });

  it('keeps pages separate and shares VLANs across them', () => {
    st().addDevice('router', 0, 0);
    const first = st().pageId;
    st().addPage();
    expect(st().pages).toHaveLength(2);
    expect(st().diagram.devices).toHaveLength(0);
    st().updateVlans([...st().diagram.vlans, { id: 50, name: 'Guest', color: '#ff0000' }]);
    st().switchPage(first);
    expect(st().diagram.devices).toHaveLength(1);
    expect(st().diagram.vlans.some((v) => v.id === 50)).toBe(true);
    const p = st().project();
    expect(p.pages).toHaveLength(2);
    expect(p.vlans.some((v) => v.id === 50)).toBe(true);
  });

  it('renames a VLAN ID everywhere, keeps the list sorted, and refuses duplicates', () => {
    const sw = st().addDevice('switch', 0, 0);
    const pc = st().addDevice('endpoint', 0, 200);
    const l = st().addLink(sw, pc)!;
    st().updateLink(l, { vlans: [30] });
    expect(st().renameVlanId(30, 5)).toBe(true);
    expect(st().diagram.vlans.map((v) => v.id)).toEqual([5, 10, 20, 99]);
    expect(st().diagram.links[0].vlans).toEqual([5]);
    expect(st().renameVlanId(5, 10)).toBe(false);
    expect(st().renameVlanId(5, 5000)).toBe(false);
  });
  it('keeps a pan and zoom per page and saves it in the file', () => {
    const first = st().pageId;
    st().setViewport({ x: 10, y: 20, zoom: 0.5 });
    const n = st().fitNonce;
    st().addPage();
    expect(st().fitNonce).toBe(n + 1); // a new page fits
    st().setViewport({ x: -300, y: 40, zoom: 2 });
    st().switchPage(first);
    expect(st().viewport).toEqual({ x: 10, y: 20, zoom: 0.5 });
    const p = parseProject(serializeProject(st().project()));
    expect(p.pages[1].view).toEqual({ x: -300, y: 40, zoom: 2 });
    expect(p.pages[0].view).toEqual({ x: 10, y: 20, zoom: 0.5 });
  });

  it('cable style: Auto buses switch-down cables, links can override, old files follow the project', () => {
    expect(autoRoute('switch', 'ap')).toBe('orth');
    expect(autoRoute('switch', 'server')).toBe('orth');
    expect(autoRoute('switch', 'endpoint')).toBe('orth');
    expect(autoRoute('router', 'firewall')).toBe('curved');
    expect(autoRoute('phone', 'endpoint')).toBe('curved');
    expect(linkRoute('curved', {}, 'switch', 'ap')).toBe('curved');
    expect(linkRoute('auto', { route: 'straight' }, 'switch', 'ap')).toBe('straight');
    const sw = st().addDevice('switch', 0, 0);
    const ap = st().addDevice('ap', 0, 200);
    const id = st().addLink(sw, ap)!;
    expect(st().diagram.links.find((l) => l.id === id)!.route).toBeUndefined();
    const raw = JSON.parse(serializeProject(st().project()));
    delete raw.cableStyle;
    raw.pages[0].links[0].route = 'curved';
    const old = parseProject(JSON.stringify(raw));
    expect(old.cableStyle).toBe('auto');
    expect(old.pages[0].links[0].route).toBeUndefined();
    raw.pages[0].links[0].route = 'straight';
    expect(parseProject(JSON.stringify(raw)).pages[0].links[0].route).toBe('straight');
  });
  it('looms take downlinks only, never uplinks or gear-to-gear cables', () => {
    const core = st().addDevice('l3', 0, -300);
    const sw = st().addDevice('switch', 0, 0);
    const pcs = [0, 1, 2].map((i) => st().addDevice('endpoint', i * 100, 200));
    const up = st().addLink(core, sw)!;
    pcs.forEach((p) => st().addLink(sw, p));
    st().select({ type: 'devices', ids: [core, sw, ...pcs] });
    expect(st().bundleSelection()).toBe('bundled');
    const looms = effectiveBundles(st().diagram);
    expect(looms).toHaveLength(1);
    expect(looms[0].hub).toBe(sw);
    expect(looms[0].links).not.toContain(up);
    expect(looms[0].links).toHaveLength(3);
    // An old file whose loom swallowed the uplink heals on load.
    st().change((d) => ({ ...d, bundles: [{ ...d.bundles![0], links: [...d.bundles![0].links, up] }] }));
    expect(effectiveBundles(st().diagram)[0].links).not.toContain(up);
  });
});
