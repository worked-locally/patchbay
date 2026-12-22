import { describe, expect, it } from 'vitest';
import { parseProject } from './io/file';
import { pngScale } from './io/export';
import { emptyDiagram, useStore } from './store';

const file = (page: object, extra: object = {}) => JSON.stringify({ version: 2, name: 'x', vlans: [], pages: [{ id: 'p', name: 'P', devices: [], links: [], ...page }], ...extra });

describe('damaged files', () => {
  it('fills in or drops what would have crashed the app', () => {
    const p = parseProject(file({
      devices: [{ id: 'a', kind: 'toaster', x: 'left', y: 4 }, { id: 'b', kind: 'switch', x: 1, y: 2, hostname: 'sw', ip: '' }, null],
      links: [{ id: 'l', a: 'a', b: 'b', cable: 'string', speed: 'fast' }],
      bundles: [{ id: 'bad', hub: 'a' }],
    }, { background: 'lava', gridSize: 0 }));
    expect(p.pages[0].devices).toHaveLength(2);
    expect(p.pages[0].devices[0]).toMatchObject({ kind: 'endpoint', x: 0, y: 4, hostname: '', ip: '' });
    expect(p.pages[0].links[0]).toMatchObject({ cable: 'copper', speed: '1g', mode: 'access', vlans: [] });
    expect(p.pages[0].bundles).toEqual([]);
    expect(p).toMatchObject({ background: 'dots', gridSize: 8 });
  });
  it('keeps the performance mode answer', () => {
    expect(parseProject(file({}, { perfMode: false })).perfMode).toBe(false);
    expect(parseProject(file({})).perfMode).toBeUndefined();
  });
});

describe('undo', () => {
  it('takes back a typed word in one step, and leaves separate edits separate', () => {
    useStore.getState().setDiagram(emptyDiagram());
    const id = useStore.getState().addDevice('switch', 0, 0);
    const before = useStore.getState().past.length;
    for (const hostname of ['c', 'co', 'cor', 'core']) useStore.getState().updateDevice(id, { hostname });
    expect(useStore.getState().past.length).toBe(before + 1);
    useStore.getState().updateDevice(id, { ip: '10.0.0.1' });
    expect(useStore.getState().past.length).toBe(before + 2);
    useStore.getState().undo();
    useStore.getState().undo();
    expect(useStore.getState().diagram.devices[0].hostname).not.toBe('core');
  });
  it('does not take back the performance mode choice', () => {
    useStore.getState().setDiagram(emptyDiagram());
    useStore.getState().addDevice('switch', 0, 0);
    useStore.getState().change((d) => ({ ...d, perfMode: true }), false);
    useStore.getState().undo();
    expect(useStore.getState().diagram.perfMode).toBe(true);
  });
});

describe('PNG export', () => {
  it('stays at 2x for normal drawings and scales huge ones down to what a browser can draw', () => {
    expect(pngScale(2000, 1200)).toBe(2);
    const k = pngScale(20000, 12000);
    expect(20000 * k).toBeLessThanOrEqual(16000);
    expect(20000 * 12000 * k * k).toBeLessThanOrEqual(100e6 + 1);
  });
});
