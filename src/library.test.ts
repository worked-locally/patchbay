import { describe, expect, it } from 'vitest';
import { KINDS, LIBRARY, LIBRARY_GROUPS } from './model/catalog';
import { ICONS } from './model/icons';
import { emptyDiagram, useStore } from './store';
import { parseProject, projectOf, serializeProject } from './io/file';

describe('device drawer (v0.5.6)', () => {
  it('offers every kind exactly once, in groups', () => {
    expect([...LIBRARY].sort()).toEqual(Object.keys(KINDS).sort());
    expect(Object.keys(ICONS).sort()).toEqual(Object.keys(KINDS).sort());
    expect(new Set(LIBRARY).size).toBe(LIBRARY.length);
    expect(LIBRARY_GROUPS.map((g) => g.label)).toEqual(['Network', 'Compute', 'End devices']);
  });
  it('opens an old patch panel as an L2 switch, keeping name, ports and cables', () => {
    const d = emptyDiagram();
    const devices = [{ id: 'pp1', kind: 'patch', hostname: 'pp-01', x: 0, y: 0 }, { id: 'sw1', kind: 'switch', hostname: 'sw-01', x: 0, y: 200 }];
    const links = [{ id: 'l1', a: 'pp1', b: 'sw1', aPort: 'eth7', bPort: 'Gi1/0/1' }];
    const p = parseProject(serializeProject(projectOf({ ...d, devices, links } as never)));
    useStore.getState().loadProject(p);
    const { diagram } = useStore.getState();
    const dev = diagram.devices.find((x) => x.id === 'pp1');
    expect(dev).toMatchObject({ kind: 'switch', hostname: 'pp-01', ports: { copper: 24 } });
    expect(diagram.links[0]).toMatchObject({ a: 'pp1', aPort: 'eth7', bPort: 'Gi1/0/1' });
  });
});

import { freePorts, isVirtual, portNames } from './model/catalog';
import { makeLink } from './store';
import type { Device, DeviceKind, Link } from './model/types';

const dev = (id: string, kind: DeviceKind): Device => ({ id, kind, hostname: id, x: 0, y: 0 } as Device);
const lk = (id: string, a: string, aPort: string, b: string, bPort: string): Link =>
  ({ id, a, b, aPort, bPort, mode: 'access', vlans: [1], cable: 'copper', speed: '1g' } as Link);

describe('end-device ports (v0.5.6)', () => {
  it('caps end devices at two, AP = uplink + console', () => {
    expect(portNames(dev('a', 'ap'))).toEqual(['eth0', 'Console']);
    for (const k of ['camera', 'printer', 'endpoint', 'vmwin', 'vmlinux'] as DeviceKind[]) expect(portNames(dev('x', k))).toEqual(['eth0', 'eth1']);
    expect(portNames(dev('p', 'phone'))).toEqual(['SW', 'PC']);
  });
  it('servers, hypervisors and server VMs keep four NICs', () => {
    for (const k of ['server', 'hypervisor', 'vmwinsrv', 'vmlinuxsrv'] as DeviceKind[]) expect(portNames(dev('x', k))).toHaveLength(4);
  });
  it('a third link to a camera is refused', () => {
    const d = { ...emptyDiagram(), devices: [dev('sw', 'switch'), dev('cam', 'camera')] };
    d.links = [lk('l1', 'sw', 'Gi1/0/1', 'cam', 'eth0'), lk('l2', 'sw', 'Gi1/0/2', 'cam', 'eth1')];
    expect(makeLink(d, 'sw', 'cam')).toBeNull();
  });
  it('old files keep a port past the cap', () => {
    const cam = dev('cam', 'camera');
    const links = [lk('l1', 'sw', 'Gi1/0/1', 'cam', 'eth3')];
    // The dropdown always lists the link's own port first, so eth3 stays selectable; the free list is the capped set.
    expect(freePorts(cam, links, 'l1')).toEqual(['eth0', 'eth1']);
  });
});

describe('VM links (v0.5.6)', () => {
  it('a link with a VM end is virtual', () => {
    const devs = new Map([dev('h', 'hypervisor'), dev('v', 'vmlinuxsrv'), dev('s', 'switch')].map((x) => [x.id, x]));
    expect(isVirtual({ a: 'h', b: 'v' }, devs)).toBe(true);
    expect(isVirtual({ a: 's', b: 'h' }, devs)).toBe(false);
  });
  it('the host side takes vSwitch ports, never runs out, and the VM keeps eth names', () => {
    const h = dev('h', 'hypervisor');
    const d = { ...emptyDiagram(), devices: [h, ...[1, 2, 3, 4, 5, 6].map((i) => dev('v' + i, 'vmwinsrv'))] };
    for (let i = 1; i <= 6; i++) {
      const l = makeLink(d, 'h', 'v' + i)!;
      expect(l.aPort).toBe(`vSwitch0/${i}`);
      expect(l.bPort).toBe('eth0');
      d.links.push(l);
    }
    // Physical NICs on the host are untouched for switch uplinks.
    expect(freePorts(h, d.links)).toEqual(['eth0', 'eth1', 'eth2', 'eth3']);
  });
});
