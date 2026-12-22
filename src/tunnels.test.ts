import { beforeEach, describe, expect, it } from 'vitest';
import { layout } from './geometry/layout';
import { parseProject, serializeProject } from './io/file';
import { plate, plateModel } from './model/faceplate';
import { PALETTES } from './model/theme';
import { nearestCloud, overlayLinks, overlaySites } from './model/tunnels';
import type { Device, DeviceKind } from './model/types';
import { emptyDiagram, planConnect, useStore, wiredSet } from './store';
import { tidyTargets } from './ui/tidy';
import acme from '../samples/acme-multisite.pby?raw';

const st = () => useStore.getState();
const add = (kind: DeviceKind, n: number) => Array.from({ length: n }, (_, i) => st().addDevice(kind, i * 200, i ? 400 : 0));
const ends = (id: string) => overlayLinks(st().diagram, id).map((l) => [l.aPort, l.bPort]);

describe('tunnels', () => {
  beforeEach(() => st().setDiagram(emptyDiagram()));

  it('builds hub-and-spoke and mesh with the right number of tunnels and no physical ports', () => {
    const r = add('router', 5);
    const hub = st().createOverlay(r, 'gre', 'hub', r[2])!;
    expect(overlayLinks(st().diagram, hub)).toHaveLength(4);
    expect(overlayLinks(st().diagram, hub).every((l) => l.a === r[2])).toBe(true);
    const mesh = st().createOverlay(r, 'wireguard', 'mesh')!;
    expect(overlayLinks(st().diagram, mesh)).toHaveLength(10);
    expect(wiredSet(st().diagram).size).toBe(0);
    const l = st().addLink(r[0], r[1])!;
    expect(st().diagram.links.find((x) => x.id === l)!.aPort).toBe('Gi0/0/0');
  });

  it('gives point-to-point types an interface per tunnel, and multipoint types one per device', () => {
    const r = add('router', 3);
    expect(ends(st().createOverlay(r, 'gre', 'hub', r[0])!)).toEqual([['Tunnel0', 'Tunnel0'], ['Tunnel1', 'Tunnel0']]);
    expect(ends(st().createOverlay(r, 'dmvpn', 'hub', r[0])!)).toEqual([['Tunnel2', 'Tunnel1'], ['Tunnel2', 'Tunnel1']]);
    expect(ends(st().createOverlay(r, 'wireguard', 'mesh')!)).toEqual([['wg0', 'wg0'], ['wg0', 'wg0'], ['wg0', 'wg0']]);
  });

  it('keeps parallel tunnels on their devices, and off the cable when there is one', () => {
    const r = add('router', 2);
    for (const t of ['gre', 'ipsec', 'dmvpn', 'vxlan', 'wireguard'] as const) st().createOverlay(r, t, 'p2p');
    const [a, b] = st().diagram.devices;
    // How far each tube's center line sits from the straight line between the two devices, and half its width.
    const lanes = () => layout(st().diagram, { lens: 'logical', palette: PALETTES.light } as Parameters<typeof layout>[1]).links.filter((l) => l.tube).map((l) => {
      const p = l.pts[0], len = Math.hypot(b.x - a.x, b.y - a.y);
      return { off: Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / len, half: l.width / 2 };
    });
    expect(lanes()).toHaveLength(5);
    for (const l of lanes()) expect(l.off + l.half).toBeLessThanOrEqual(23);
    st().undo(); st().undo(); st().undo(); st().undo();
    expect(lanes()).toEqual([{ off: 0, half: 6.5 }]);
    st().addLink(r[0], r[1]);
    for (const l of lanes()) expect(l.off - l.half).toBeGreaterThanOrEqual(4);
  });

  it('adds only the tunnels a new site is missing, and leaves deleted ones deleted', () => {
    const r = add('firewall', 4);
    const o = st().createOverlay(r.slice(0, 3), 'ipsec', 'mesh')!;
    st().select({ type: 'link', id: overlayLinks(st().diagram, o)[0].id });
    st().deleteSelection();
    expect(overlayLinks(st().diagram, o)).toHaveLength(2);
    expect(st().addSites(o, [r[3]])).toBe(3);
    expect(overlayLinks(st().diagram, o)).toHaveLength(5);
    st().undo();
    expect(overlayLinks(st().diagram, o)).toHaveLength(2);
  });

  it('turns point-to-point into hub-and-spoke when a third site joins', () => {
    const r = add('router', 3);
    const o = st().createOverlay(r.slice(0, 2), 'gre', 'p2p')!;
    st().addSites(o, [r[2]]);
    const ov = st().diagram.overlays![0];
    expect([ov.topo, ov.hub, overlayLinks(st().diagram, o).length]).toEqual(['hub', r[0], 2]);
  });

  it('reshapes, retypes and moves the hub, keeping tunnels that still fit', () => {
    const r = add('router', 4);
    const o = st().createOverlay(r, 'gre', 'mesh')!;
    const keep = overlayLinks(st().diagram, o).find((l) => l.a === r[0] && l.b === r[1])!;
    st().updateLink(keep.id, { aIp: '172.16.0.1', aPort: 'Tunnel900' });
    st().updateOverlay(o, { type: 'ipsec' });
    expect(st().diagram.links.find((l) => l.id === keep.id)!.aPort).toBe('Tunnel900');
    st().updateLink(keep.id, { aPort: 'to-branch' });
    st().updateOverlay(o, { topo: 'hub', hub: r[0] });
    expect(overlayLinks(st().diagram, o)).toHaveLength(3);
    st().updateOverlay(o, { type: 'wireguard' });
    const k = st().diagram.links.find((l) => l.id === keep.id)!;
    expect([k.aIp, k.aPort, k.bPort]).toEqual(['172.16.0.1', 'to-branch', 'wg0']);
    st().updateOverlay(o, { hub: r[3] });
    expect(overlaySites(st().diagram, o)[0]).toBe(r[3]);
    expect(overlayLinks(st().diagram, o)).toHaveLength(3);
  });

  it('drops an overlay with its last tunnel, and round-trips the rest through a file', () => {
    const r = add('router', 3);
    const o = st().createOverlay(r, 'dmvpn', 'hub', r[0])!;
    const back = parseProject(serializeProject(st().project()));
    expect(back.pages[0].overlays![0]).toMatchObject({ id: o, type: 'dmvpn', topo: 'hub', hub: r[0] });
    expect(back.pages[0].links.filter((l) => l.tunnel === o)).toHaveLength(2);
    // A tunnel that points at no overlay is dropped rather than shown as a cable.
    const broken = JSON.parse(serializeProject(st().project()));
    delete broken.pages[0].overlays;
    expect(parseProject(JSON.stringify(broken)).pages[0].links).toHaveLength(0);
    st().select({ type: 'devices', ids: [r[0]] });
    st().deleteSelection();
    expect(st().diagram.overlays).toEqual([]);
  });

  it('copies an overlay with its sites as a new one', () => {
    const r = add('router', 3);
    const o = st().createOverlay(r, 'gre', 'hub', r[0])!;
    st().select({ type: 'devices', ids: r });
    st().duplicateSelection();
    const [a, b] = st().diagram.overlays!;
    expect(a.id).toBe(o);
    expect(b.id).not.toBe(o);
    expect(r).not.toContain(b.hub);
    expect(overlayLinks(st().diagram, b.id)).toHaveLength(2);
    expect(a.name).not.toBe(b.name);
  });

  it('finds each site\'s carrier cloud, and leaves a tie for you to pick', () => {
    const [r, r2] = add('router', 2), fw = st().addDevice('firewall', 0, 200);
    const [c1, c2] = add('cloud', 2);
    st().addLink(r, c1); st().addLink(r, fw); st().addLink(r2, c1); st().addLink(r2, c2);
    expect(nearestCloud(st().diagram, fw)).toBe(c1);
    expect(nearestCloud(st().diagram, r2)).toBeUndefined();
    st().createOverlay([fw, r2], 'ipsec', 'p2p');
    expect(st().diagram.overlays![0].via).toEqual({ [fw]: c1 });
    st().select({ type: 'devices', ids: [c1] }); st().deleteSelection();
    expect(st().diagram.overlays![0].via).toEqual({});
  });

  it('draws straight tubes under the cables, side by side for a shared pair, ghosted in Physical', () => {
    const r = add('router', 2);
    st().addLink(r[0], r[1]);
    st().createOverlay(r, 'gre', 'p2p'); st().createOverlay([r[1], r[0]], 'ipsec', 'p2p');
    const v = (lens: 'logical' | 'physical') => layout(st().diagram, { lens, palette: PALETTES.light });
    const t = v('logical').links;
    expect(t.map((l) => !!l.tube)).toEqual([true, true, false]);
    expect(t[0].d).not.toBe(t[1].d);
    expect(t[0].tube!.ghost).toBe(false);
    expect(v('physical').links[0].tube!.ghost).toBe(true);
    expect(v('physical').tags).toHaveLength(2);
    expect(v('logical').tubeLabels.map((x) => x.text).sort()).toEqual(['GRE', 'IPsec']);
  });

  it('keeps a tunnel past a site in between apart from the ones to that site', () => {
    const r = [0, 300, 600].map((x) => st().addDevice('router', x, 0));
    st().createOverlay(r, 'ipsec', 'mesh');
    const ys = layout(st().diagram, { lens: 'logical', palette: PALETTES.light }).links.map((l) => l.pts[0].y);
    expect(ys.map(Math.abs)).toEqual([0, 15, 0]);
  });

  it('never changes what Tidy or Connect does', () => {
    const p = parseProject(acme);
    st().loadProject(p);
    st().switchPage(p.pages[1].id);
    const before = tidyTargets(st().diagram);
    st().createOverlay(st().diagram.devices.map((x) => x.id), 'dmvpn', 'mesh');
    expect(st().diagram.links.some((l) => l.tunnel)).toBe(true);
    expect(tidyTargets(st().diagram)).toEqual(before);
    st().setDiagram(emptyDiagram());
    const sw = add('l3', 2), pc = st().addDevice('endpoint', 0, 800);
    st().createOverlay(sw, 'vxlan', 'p2p');
    expect(planConnect(st().diagram, sw[0], [pc]).links[0].aPort).toBe('Gi1/0/1');
  });
});

describe('faceplate', () => {
  const dev = (kind: DeviceKind, copper: number, sfp: number, sfpPlus: number, qsfp = 0, extra: Partial<Device> = {}): Device => ({ id: 'x', kind, x: 0, y: 0, hostname: 'x', ip: '', ports: { copper, sfp, sfpPlus, qsfp }, ...extra });
  const none = { links: [] };

  it('invents a model from the ports unless one is typed', () => {
    expect(plateModel(dev('switch', 24, 0, 4))).toBe('PB-S24-4X');
    expect(plateModel(dev('l3', 0, 0, 48, 4))).toBe('PB-D48X-4Q');
    expect(plateModel(dev('router', 4, 0, 4))).toBe('PB-R4-4M');
    expect(plateModel(dev('firewall', 8, 0, 2, 0, { model: 'PA-440' }))).toBe('PA-440');
  });

  it('labels ports the way each device does', () => {
    const lab = (d: Device) => plate(none, d).rows.flat().map((b) => b.ports.map((p) => p.label));
    expect(lab(dev('firewall', 8, 0, 2))[1]).toEqual(['9', '10']);
    expect(lab(dev('router', 2, 0, 2))).toEqual([['Gi0/0/0', 'Gi0/0/1'], ['0/2/0', '0/2/1']]);
    expect(lab(dev('switch', 4, 0, 2))).toEqual([['1', '2', '3', '4'], ['1', '2']]);
  });

  it('fits every port mix, adding rack units when one is full', () => {
    expect(plate(none, dev('switch', 48, 0, 4)).rows).toHaveLength(1);
    expect(plate(none, dev('l3', 0, 0, 48, 4)).rows).toHaveLength(1);
    for (const c of [0, 4, 8, 12, 24, 48]) for (const s of [0, 4, 8, 24, 48]) for (const x of [0, 2, 4, 8, 24, 48]) for (const q of [0, 2, 4]) for (const k of ['switch', 'router', 'firewall'] as const) {
      const p = plate(none, dev(k, c, s, x, q));
      expect(p.total).toBe(c + s + x + q);
      for (const r of p.rows) expect(r.reduce((n, b) => n + b.width + 29, -29)).toBeLessThanOrEqual(960);
    }
  });

  it('counts used ports, ignores tunnels, and keeps links on ports that are gone', () => {
    st().setDiagram(emptyDiagram());
    const a = st().addDevice('router', 0, 0), b = st().addDevice('router', 0, 300);
    st().addLink(a, b); st().createOverlay([a, b], 'gre', 'p2p');
    const get = () => st().diagram.devices.find((x) => x.id === a)!;
    expect(plate(st().diagram, get())).toMatchObject({ used: 1, total: 6, strays: [] });
    st().updateDevice(a, { ports: { copper: 0, sfp: 0, sfpPlus: 2, qsfp: 0 } });
    const p = plate(st().diagram, get());
    expect([p.used, p.strays.length]).toEqual([0, 1]);
  });
});
