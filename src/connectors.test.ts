import { beforeEach, describe, expect, it } from 'vitest';
import { layout } from './geometry/layout';
import { parseProject, serializeProject } from './io/file';
import { PALETTES } from './model/theme';
import { emptyDiagram, useStore } from './store';

const st = () => useStore.getState();
const view = () => layout(st().diagram, { lens: 'logical', palette: PALETTES.light });
const note = (x: number, y: number, text = 'n') => st().addItem({ type: 'note', x, y, w: 160, h: 40, text });

describe('connectors', () => {
  beforeEach(() => st().setDiagram(emptyDiagram()));

  it('chains notes, joins a shape to a device, and never becomes a cable', () => {
    const a = note(0, 0), b = note(300, 0), c = note(600, 0);
    const sh = st().addItem({ type: 'shape', shape: 'rect', x: 0, y: 200, w: 160, h: 90 });
    const dev = st().addDevice('firewall', 600, 245);
    expect(st().addConnector(a, b)).toBeTruthy();
    st().addConnector(b, c);
    st().addConnector(sh, dev);
    expect(st().diagram.links).toHaveLength(0);
    const v = view();
    expect(v.arrows).toHaveLength(3);
    // Level neighbours get a level arrow that stops short of both boxes.
    expect(v.arrows[0].pts[0].y).toBe(v.arrows[0].pts.at(-1)!.y);
    expect(v.arrows[0].pts[0].x).toBe(166);
    expect(v.arrows[0].pts.at(-1)!.x).toBe(294);
    expect(v.arrows[0].heads).toEqual([{ x: 294, y: v.arrows[0].pts[0].y, angle: 0 }]);
  });

  it('refuses zones and itself, keeps one arrow per direction, and loops the way back underneath', () => {
    const a = note(0, 0), b = note(300, 0);
    const z = st().addItem({ type: 'zone', x: -50, y: 200, w: 300, h: 200 });
    expect(st().addConnector(a, a)).toBeNull();
    expect(st().addConnector(a, z)).toBeNull();
    const first = st().addConnector(a, b);
    expect(st().addConnector(a, b)).toBe(first);
    st().addConnector(b, a);
    const [ab, ba] = view().arrows;
    expect(st().diagram.connectors).toHaveLength(2);
    expect(ba.mid.y).toBeGreaterThan(ab.mid.y + 30);
    expect(ba.heads[0].angle).toBe(-90);
  });

  it('follows its ends, and goes when either end is deleted', () => {
    const a = note(0, 0), b = note(300, 0);
    st().addConnector(a, b);
    st().updateItem(b, { x: 500 });
    expect(view().arrows[0].pts.at(-1)!.x).toBe(494);
    st().select({ type: 'devices', ids: [], items: [b] });
    st().deleteSelection();
    expect(st().diagram.connectors).toHaveLength(0);
    st().undo();
    expect(st().diagram.connectors).toHaveLength(1);
  });

  it('edits, deletes, saves, reopens and copies', () => {
    const a = note(0, 0), b = note(300, 0);
    const id = st().addConnector(a, b)!;
    st().updateConnector(id, { label: 'approved', dash: true, heads: 'both' });
    expect(view().arrows[0].heads).toHaveLength(2);
    const back = parseProject(serializeProject(st().project()));
    expect(back.pages[0].connectors).toEqual([{ id, a, b, label: 'approved', dash: true, heads: 'both' }]);
    st().select({ type: 'devices', ids: [], items: [a, b] });
    st().duplicateSelection();
    const [, copy] = st().diagram.connectors!;
    expect(copy).toMatchObject({ label: 'approved' });
    expect([a, b]).not.toContain(copy.a);
    st().select({ type: 'connector', id });
    st().deleteSelection();
    expect(st().diagram.connectors).toHaveLength(1);
  });

  it('writes tunnel IPs on the tube unless the project hides them', () => {
    const r = [st().addDevice('router', 0, 0), st().addDevice('router', 600, 0)];
    st().createOverlay(r, 'gre', 'p2p');
    const l = st().diagram.links[0];
    st().updateLink(l.id, { aIp: '172.16.0.1', bIp: '172.16.0.2', subnet: '172.16.0.0/30' });
    st().select(null);
    expect(view().tubeLabels.map((t) => t.text)).toEqual(['172.16.0.1', '172.16.0.2', 'GRE']);
    expect(view().tubeLabels.at(-1)!.sub).toBe('172.16.0.0/30');
    st().change((d) => ({ ...d, tunnelIps: false }));
    expect(view().tubeLabels.map((t) => t.text)).toEqual(['GRE']);
    expect(parseProject(serializeProject(st().project())).tunnelIps).toBe(false);
    // Short tube: last octets only, then type only.
    st().change((d) => ({ ...d, tunnelIps: undefined }));
    st().moveDevices({ [r[1]]: { x: 250, y: 0 } });
    expect(view().tubeLabels.map((t) => t.text)).toContain('.1');
    st().moveDevices({ [r[1]]: { x: 130, y: 0 } });
    expect(view().tubeLabels.map((t) => t.text)).toEqual(['GRE']);
  });
});
