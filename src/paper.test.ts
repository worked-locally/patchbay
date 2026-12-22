import { beforeEach, describe, expect, it } from 'vitest';
import { emptyDiagram, useStore } from './store';
import { biggerSheet, cleanPaper, drawingBounds, fitPaper, fitScale, printArea, READABLE, reshape, sheetRect, tiles } from './model/paper';
import { pageDiagram, parseProject, serializeProject } from './io/file';
import bigCampus from '../samples/big-campus.pby?raw';

const st = () => useStore.getState();
const inside = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;

describe('v0.5.3: paper layout', () => {
  beforeEach(() => st().setDiagram(emptyDiagram()));

  it('Canvas -> Paper drops a sheet over the drawing without moving anything; Paper -> Canvas hides it', () => {
    st().addDevice('router', 100, 100);
    st().addDevice('switch', 900, 160);
    st().addDevice('switch', 500, 420);
    const before = JSON.stringify(st().diagram.devices);
    st().setPaperMode(true);
    const p = st().diagram.paper!;
    expect(p.on).toBe(true);
    expect(p.orient).toBe('landscape'); // wide drawing
    expect(p.scale).toBeLessThanOrEqual(1);
    expect(inside(drawingBounds(st().diagram)!, printArea(p))).toBe(true);
    expect(JSON.stringify(st().diagram.devices)).toBe(before);
    st().setPaperMode(false);
    expect(st().diagram.paper!.on).toBe(false);
    expect(JSON.stringify(st().diagram.devices)).toBe(before);
    st().undo(); // one undo puts the sheet back
    expect(st().diagram.paper!.on).toBe(true);
  });

  it('a tall drawing turns portrait; a small one never prints bigger than 100%', () => {
    st().addDevice('router', 100, 100);
    st().addDevice('switch', 120, 1400);
    expect(fitPaper(st().diagram).orient).toBe('portrait');
    st().setDiagram(emptyDiagram());
    st().addDevice('router', 100, 100);
    expect(fitPaper(st().diagram).scale).toBe(1);
  });

  it('changing size or turn keeps the sheet centered and its scale', () => {
    st().addDevice('router', 0, 0);
    st().addDevice('switch', 700, 300);
    const p = fitPaper(st().diagram);
    const q = reshape(p, 'tabloid', p.orient === 'portrait' ? 'landscape' : 'portrait');
    const a = sheetRect(p), b = sheetRect(q);
    expect(q.scale).toBe(p.scale);
    expect(Math.abs(a.x + a.w / 2 - (b.x + b.w / 2))).toBeLessThanOrEqual(1);
    expect(Math.abs(a.y + a.h / 2 - (b.y + b.h / 2))).toBeLessThanOrEqual(1);
  });

  it('a big campus warns small on Letter, offers a bigger sheet or a split that covers it all', () => {
    const p = parseProject(bigCampus);
    const d = pageDiagram(p, p.pages[0]);
    const r = drawingBounds(d)!;
    const s = fitScale(r, 'letter', 'landscape');
    if (s < READABLE) {
      const t = tiles(r, 'letter', 'landscape', 1);
      expect(t.length).toBeGreaterThan(1);
      const u = { x: Math.min(...t.map((x) => x.x)), y: Math.min(...t.map((x) => x.y)), w: 0, h: 0 };
      u.w = Math.max(...t.map((x) => x.x + x.w)) - u.x;
      u.h = Math.max(...t.map((x) => x.y + x.h)) - u.y;
      expect(inside(r, u)).toBe(true);
      const b = biggerSheet(r, 'letter');
      if (b) expect(fitScale(r, b, 'landscape') >= READABLE || fitScale(r, b, 'portrait') >= READABLE).toBe(true);
    }
  });

  it('saves the sheet with its page; new pages start as Canvas; junk paper is dropped', () => {
    st().addDevice('router', 100, 100);
    st().setPaperMode(true);
    const back = parseProject(serializeProject(st().project()));
    expect(back.pages[0].paper).toMatchObject({ on: true, size: 'letter' });
    st().addPage();
    expect(st().diagram.paper).toBeUndefined();
    expect(cleanPaper({ on: true, size: 'b5', x: 0, y: 0, scale: 1 })).toBeUndefined();
    expect(cleanPaper({ on: true, size: 'a4', x: 0, y: 0, scale: 0 })).toBeUndefined();
  });
});
