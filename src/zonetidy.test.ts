import { describe, expect, it } from 'vitest';
import { devRect, parentZone, zoneMap, ZONE_HEAD } from './model/items';
import { parseProject, pageDiagram } from './io/file';
import { zoneTidy } from './geometry/zonetidy';
import { tidyTargets } from './ui/tidy';
import type { Diagram } from './model/types';
import netCore from '../samples/network-core.pby?raw';
import bigCampus from '../samples/big-campus.pby?raw';
import acme from '../samples/acme-multisite.pby?raw';
import branchKit from '../samples/branch-kit.pby?raw';
import zoneStress from '../samples/zone-stress.pby?raw';

type Rect = { x: number; y: number; w: number; h: number };
const hit = (p: Rect, q: Rect) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
const pages = (text: string) => { const p = parseProject(text); return p.pages.map((pg) => ({ name: pg.name, d: pageDiagram(p, pg) })); };
const all = [...pages(acme), ...pages(branchKit), ...pages(zoneStress), ...pages(netCore), ...pages(bigCampus)];
const zoned = all.filter(({ d }) => d.items?.some((z) => z.type === 'zone'));

/** Everything Tidy breaks on a zoned page: devices on zones they aren't in or on name strips, overlapping zones. */
function problems(d: Diagram): string[] {
  const { target, boxes } = tidyTargets(d, []);
  const items = d.items ?? [];
  const zones = items.filter((z) => z.type === 'zone');
  const zm = zoneMap(d);
  const chain = (zid: string) => { const a = [zid]; let z = items.find((i) => i.id === zid); while (z && (z = parentZone(items, z))) a.push(z.id); return a; };
  const zb = (z: Rect & { id: string }): Rect => boxes[z.id] ?? z;
  const out: string[] = [];
  for (const dv of d.devices) {
    const r = devRect(target[dv.id] ?? dv), mine = zm.has(dv.id) ? chain(zm.get(dv.id)!) : [];
    for (const z of zones) {
      const b = zb(z);
      if (mine.includes(z.id)) { if (r.y < b.y + ZONE_HEAD) out.push(`${dv.hostname} on the name strip of ${z.text}`); }
      else if (hit(r, b)) out.push(`${dv.hostname} on ${z.text}`);
    }
  }
  for (const a of zones) for (const b of zones)
    if (a.id < b.id && !chain(a.id).includes(b.id) && !chain(b.id).includes(a.id) && hit(zb(a), zb(b))) out.push(`${a.text} overlaps ${b.text}`);
  return out;
}

describe('zone-first Tidy', () => {
  it.each(zoned.map(({ name, d }) => [name, d] as const))('leaves "%s" with no device on a header or a foreign zone, and no zones overlapping', (_, d) => {
    expect(problems(d)).toEqual([]);
  });

  it('fixes HQ campus, where the old Tidy stacked Data hall, BLDG 2 and MDF on each other', () => {
    const d = pages(acme).find((p) => p.name === 'HQ campus')!.d;
    expect(zoneTidy(d)).not.toBeNull();
    expect(problems(d)).toEqual([]);
  });

  it('keeps a locked zone and everything in it exactly where it was', () => {
    for (const { d } of zoned) {
      const lockedZones = (d.items ?? []).filter((z) => z.type === 'zone' && z.locked);
      if (!lockedZones.length) continue;
      const { target, boxes } = tidyTargets(d, []);
      for (const z of lockedZones) {
        expect(boxes[z.id]).toBeUndefined();
        for (const dv of d.devices) if (dv.x >= z.x && dv.x <= z.x + z.w && dv.y >= z.y && dv.y <= z.y + z.h) expect(target[dv.id]).toBeUndefined();
      }
    }
  });

  it('puts a redundant pair side by side inside a zone (fw-01/fw-02, core-01/core-02)', () => {
    const d = pages(acme).find((p) => p.name === 'HQ campus')!.d;
    const { target } = tidyTargets(d, []);
    const at = (h: string) => { const dv = d.devices.find((x) => x.hostname === h)!; return target[dv.id] ?? dv; };
    expect(at('fw-01').y).toBe(at('fw-02').y);
    expect(at('core-01').y).toBe(at('core-02').y);
  });

  it('orders sibling zones by uplink port, then name (Rack A01, A02, A03)', () => {
    const d = pages(acme).find((p) => p.name.startsWith('DC racks'))!.d;
    const { boxes } = tidyTargets(d, []);
    const x = (t: string) => boxes[(d.items ?? []).find((z) => z.text === t)!.id].x;
    expect(x('Rack A01')).toBeLessThan(x('Rack A02'));
    expect(x('Rack A02')).toBeLessThan(x('Rack A03'));
  });

  it('leaves pages without zones to the plain Tidy', () => {
    for (const { d } of all) if (!d.items?.some((z) => z.type === 'zone')) expect(zoneTidy(d)).toBeNull();
  });

  it('falls back to the plain Tidy with two locked zones', () => {
    const d = structuredClone(pages(acme).find((p) => p.name === 'HQ campus')!.d);
    d.items = d.items!.map((z) => (z.text === 'IDF-2A' || z.text === 'Row A' ? { ...z, locked: true } : z));
    expect(zoneTidy(d)).toBeNull();
  });
});
