import { describe, expect, it } from 'vitest';
import { layout, linkColors, tagText } from './layout';
import { along, route, snapLabel } from './route';
import { PALETTES } from '../model/theme';
import { DEFAULT_VLANS, freePorts, portNames, suggestMode } from '../model/catalog';
import { pageDiagram, parseProject, projectOf, serializeProject } from '../io/file';
import { ICONS, backingFor } from '../model/icons';
import { effectiveBundles } from './bundles';
import { sampleDiagram } from '../sample';
import netCore from '../../samples/network-core.pby?raw';
import bigCampus from '../../samples/big-campus.pby?raw';
import acme from '../../samples/acme-multisite.pby?raw';
import branchKit from '../../samples/branch-kit.pby?raw';
import zoneStress from '../../samples/zone-stress.pby?raw';
import { arrange } from './arrange';

const P = PALETTES.light;

describe('route', () => {
  it('runs center to center for every style', () => {
    for (const style of ['curved', 'straight', 'orth'] as const) {
      const r = route({ x: 0, y: 0 }, { x: 200, y: 120 }, style);
      expect(r.d.startsWith('M0 0')).toBe(true);
      expect(r.pts[0]).toEqual({ x: 0, y: 0 });
      expect(r.pts[r.pts.length - 1]).toEqual({ x: 200, y: 120 });
    }
  });
  it('measures distance along a path', () => {
    const r = route({ x: 0, y: 0 }, { x: 100, y: 0 }, 'straight');
    expect(along(r.pts, 30).x).toBeCloseTo(30);
    expect(along(r.pts, 30, true).x).toBeCloseTo(70);
  });
});

describe('magnetic labels', () => {
  it('snaps to the nearest slot when released close to it', () => {
    expect(snapLabel({ x: 40, y: -10 }, 80, 32)).toEqual({ slot: 'right' });
  });
  it('keeps a free spot on a short leash', () => {
    const p = snapLabel({ x: 400, y: 400 }, 80, 32) as { dx: number; dy: number };
    expect(Math.hypot(p.dx + 40, p.dy + 16)).toBeLessThanOrEqual(120.01);
  });
});

describe('layout', () => {
  const d = sampleDiagram();
  it('colors trunks with a VLAN gradient and routed links with the routed color', () => {
    const devs = new Map(d.devices.map((x) => [x.id, x]));
    expect(linkColors(d.links.find((l) => l.id === 'l2')!, devs, d, 'logical', P)).toHaveLength(3);
    expect(linkColors(d.links.find((l) => l.id === 'l1')!, devs, d, 'logical', P)).toEqual([P.routed]);
    expect(linkColors(d.links.find((l) => l.id === 'l0')!, devs, d, 'logical', P)).toEqual([P.wan]);
    expect(linkColors(d.links.find((l) => l.id === 'l1')!, devs, d, 'physical', P)).toEqual([P.cable.sm]);
  });
  it('shows IPs on routed links in Logical and ports in Physical', () => {
    const l1 = d.links.find((l) => l.id === 'l1')!;
    expect(tagText(l1, 'a', 'logical')).toBe('10.255.0.1');
    expect(tagText(l1, 'a', 'physical')).toBe('Te0/2/0');
  });
  it('places labels so they do not overlap icons or each other', () => {
    const v = layout(d, { lens: 'physical', palette: P });
    expect(v.labels).toHaveLength(d.devices.length);
    expect(v.tags.length).toBe(d.links.length * 2);
    const boxes = v.labels;
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const ov = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
        expect(ov).toBe(0);
      }
  });
});

describe('voice and end devices', () => {
  it('blends data and voice VLANs on a phone access port', () => {
    const d = sampleDiagram();
    const devs = new Map(d.devices.map((x) => [x.id, x]));
    const l = { ...d.links.find((x) => x.id === 'l5')!, voiceVlan: 20 };
    expect(linkColors(l, devs, d, 'logical', P)).toEqual([DEFAULT_VLANS[0].color, DEFAULT_VLANS[1].color]);
  });
  it('lets phones, PCs, cameras and printers skip the IP', () => {
    const d = sampleDiagram();
    d.devices.push({ id: 'p1', kind: 'phone', x: 0, y: 900, hostname: 'phone-01', ip: '' });
    d.devices.push({ id: 's1', kind: 'server', x: 300, y: 900, hostname: 'srv-02', ip: '' });
    const v = layout(d, { lens: 'logical', palette: P });
    const phone = v.labels.find((x) => x.id === 'p1')!, srv = v.labels.find((x) => x.id === 's1')!;
    expect([phone.ipText, phone.warn]).toEqual(['DHCP', false]);
    expect([srv.ipText, srv.warn]).toEqual(['IP required', true]);
    expect(portNames(d.devices.find((x) => x.id === 'p1')!)).toEqual(['SW', 'PC']);
  });
});

describe('ports and files', () => {
  it('names switch and router ports', () => {
    const d = sampleDiagram();
    const acc1 = d.devices.find((x) => x.id === 'acc1')!;
    expect(portNames(acc1)).toHaveLength(52);
    expect(freePorts(acc1, d.links)).not.toContain('Gi1/0/39');
    expect(suggestMode(d.devices[1], d.devices[2])).toBe('routed');
  });
  it('round-trips a project through the file format', () => {
    const p = projectOf(sampleDiagram());
    expect(parseProject(serializeProject(p))).toEqual(p);
    expect(() => parseProject('{"hello":1}')).toThrow(/Patchbay/);
  });
  it('opens a v0.2 single-diagram file as a one-page project', () => {
    const d = sampleDiagram();
    const p = parseProject(JSON.stringify(d));
    expect(p.version).toBe(2);
    expect(p.pages).toHaveLength(1);
    expect(p.pages[0].name).toBe('Page 1');
    expect(pageDiagram(p, p.pages[0]).devices).toEqual(d.devices);
    expect(p.autoBundle).toEqual({ on: false, at: 5 });
  });
});

describe('icons', () => {
  it('gives every icon a backing so links never show through it', () => {
    for (const k of Object.keys(ICONS)) expect(backingFor(k), k).toBeTruthy();
  });
});

describe('looms', () => {
  const fan = () => {
    const d = sampleDiagram();
    for (let i = 0; i < 5; i++) {
      d.devices.push({ id: `pc${i}`, kind: 'endpoint', x: 300 + i * 90, y: 900, hostname: `pc-0${i}`, ip: '' });
      d.links.push({ id: `f${i}`, a: 'acc1', b: `pc${i}`, aPort: `Gi1/0/${i + 1}`, bPort: 'eth0', mode: 'access', vlans: [10], cable: 'copper', speed: '1g', route: 'curved' });
    }
    return d;
  };
  it('auto-bundles only when switched on and at the threshold', () => {
    const d = fan();
    expect(effectiveBundles(d)).toHaveLength(0);
    d.autoBundle = { on: true, at: 5 };
    const b = effectiveBundles(d);
    expect(b).toHaveLength(1);
    expect(b[0].hub).toBe('acc1');
    expect(b[0].links.filter((x) => x.startsWith('f'))).toHaveLength(5);
    d.autoBundle = { on: true, at: 9 };
    expect(effectiveBundles(d)).toHaveLength(0);
  });
  it('folds a loom and its end devices into one stack, and fans out in Physical', () => {
    const d = fan();
    // A PC behind pc0 rides inside the stack.
    d.devices.push({ id: 'rider', kind: 'endpoint', x: 300, y: 1000, hostname: 'pc-99', ip: '' });
    d.links.push({ id: 'r1', a: 'pc0', b: 'rider', aPort: 'eth1', bPort: 'eth0', mode: 'access', vlans: [10], cable: 'copper', speed: '1g', route: 'curved' });
    d.bundles = [{ id: 'm1', hub: 'acc1', links: ['f0', 'f1', 'f2', 'f3', 'f4'] }];
    const v = layout(d, { lens: 'logical', palette: P });
    expect(v.trunks).toHaveLength(1);
    expect(v.stacks).toHaveLength(1);
    expect(v.stacks[0].n).toBe(5);
    expect(v.stacks[0].members).toHaveLength(6);
    expect(v.stacks[0].title).toBe('6 PCs');
    expect(v.labels.some((l) => l.id === 'pc0' || l.id === 'rider')).toBe(false);
    expect(v.links.some((l) => ['f0', 'r1'].includes(l.id))).toBe(false);
    const phys = layout(d, { lens: 'physical', palette: P });
    expect(phys.stacks).toHaveLength(1);
    const open = layout(d, { lens: 'physical', palette: P, expanded: ['m1'] });
    expect(open.trunks).toHaveLength(0);
    expect(open.stacks).toHaveLength(0);
    expect(open.links.filter((l) => l.foldOf === 'm1')).toHaveLength(5);
    // Logical ignores fan-out: looms stay bundled.
    expect(layout(d, { lens: 'logical', palette: P, expanded: ['m1'] }).trunks).toHaveLength(1);
  });
  it('dims links that do not carry the highlighted VLAN', () => {
    const v = layout(sampleDiagram(), { lens: 'logical', palette: P, highlightVlan: 30 });
    expect(v.links.find((l) => l.id === 'l1')!.dim).toBe(true);
    expect(v.links.find((l) => l.id === 'l2')!.dim).toBe(true);
    expect(v.links.find((l) => l.id === 'l3')!.dim).toBe(false);
  });
});

describe('help', () => {
  it('finds the loom article for "bundle" and lists every shortcut', async () => {
    const { searchHelp, SHORTCUT_ORDER } = await import('../ui/help');
    const { KEYS } = await import('../ui/shortcuts');
    expect(searchHelp('bundle')[0].id).toBe('looms');
    expect(searchHelp('ctrl+k')[0].id).toBe('search');
    // Two actions may share a key only where the selection decides between them.
    const byKey = new Map<string, string[]>();
    for (const [a, k] of Object.entries(KEYS)) byKey.set(k, [...(byKey.get(k) ?? []), a]);
    expect([...byKey.values()].filter((x) => x.length > 1).map((x) => x.sort())).toEqual([['connect', 'link'], ['edit', 'faceplate']]);
    expect(new Set(SHORTCUT_ORDER)).toEqual(new Set(Object.keys(KEYS)));
  });
});

describe('file format', () => {
  it('keeps canvas colors per theme in the project file', () => {
    const d = sampleDiagram();
    d.canvasColors = { light: { bg: '#FFFFFF', pattern: '#B8C0CC' } };
    const p = parseProject(serializeProject(projectOf(d)));
    expect(p.canvasColors).toEqual({ light: { bg: '#FFFFFF', pattern: '#B8C0CC' } });
  });
});

import { route as busRoute } from './route';
import { matches } from '../ui/shortcuts';
describe('bus routing and keys', () => {
  it('right-angle runs under one switch share a bus height', () => {
    const sw = { x: 0, y: 0 };
    const bend = (to: { x: number; y: number }) => Number(/L[-\d.]+ ([-\d.]+)/.exec(busRoute(sw, to, 'orth').d)![1]);
    // Devices at different depths still turn on the same line just under the switch.
    expect(bend({ x: -200, y: 150 })).toBe(bend({ x: 240, y: 210 }));
  });
  it('Shift+1 matches by physical key, plain 1 does not', () => {
    const ev = (key: string, code: string, shiftKey: boolean) => ({ key, code, shiftKey, ctrlKey: false, metaKey: false, altKey: false }) as KeyboardEvent;
    expect(matches(ev('!', 'Digit1', true), 'Shift+1')).toBe(true);
    expect(matches(ev('1', 'Digit1', false), 'Shift+1')).toBe(false);
    expect(matches(ev('0', 'Digit0', false), '0')).toBe(true);
  });
  it('port tags never overlap each other, before or after Tidy, in both lenses (sample projects)', () => {
    for (const [file, text] of [['network-core', netCore], ['big-campus', bigCampus], ['acme', acme], ['branch-kit', branchKit], ['zone-stress', zoneStress]]) {
      const proj = parseProject(text);
      for (const pg of proj.pages) {
        const d0 = pageDiagram(proj, pg);
        const pos = arrange(d0);
        const tidied = { ...d0, devices: d0.devices.map((x) => (pos[x.id] ? { ...x, ...pos[x.id] } : x)) };
        for (const d of [d0, tidied]) {
          const views = [layout(d, { lens: 'physical', palette: P }), ...d.links.slice(0, 12).map((l) => layout(d, { lens: 'logical', palette: P, selectedLink: l.id }))];
          for (const v of views)
            for (let i = 0; i < v.tags.length; i++)
              for (let j = i + 1; j < v.tags.length; j++) {
                const a = v.tags[i], b = v.tags[j];
                const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + 20, b.y + 20) - Math.max(a.y, b.y);
                if (ox > 1 && oy > 1) throw new Error(`${file} / ${pg.name}: "${a.text}" overlaps "${b.text}"`);
              }
        }
      }
    }
  });
});
