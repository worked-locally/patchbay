import { describe, expect, it } from 'vitest';
import { freePorts, PORT_PRESETS, portNames, uplinkKey, UPLINKS, withUplink } from './model/catalog';
import { plate } from './model/faceplate';
import { portMedia } from './model/media';
import type { Device, Link } from './model/types';

const sw = (extra: Partial<Device> = {}): Device => ({ id: 's', kind: 'switch', x: 0, y: 0, hostname: 's', ip: '', ports: { copper: 48, sfp: 0, sfpPlus: 4, qsfp: 0 }, ...extra });

describe('stacked switches', () => {
  it('numbers ports by member and hands out all copper before uplinks', () => {
    const names = portNames(sw({ stack: 2 }));
    expect(names).toHaveLength(104);
    expect(names[48]).toBe('Gi2/0/1');
    expect(names[96]).toBe('Te1/1/1');
    expect(names[103]).toBe('Te2/1/4');
  });
  it('keeps existing port names when a switch becomes a stack', () => {
    const before = portNames(sw()), after = portNames(sw({ stack: 3 }));
    expect(before.every((n) => after.includes(n))).toBe(true);
  });
  it('gives each member its own plate and flags links on removed members', () => {
    const link = { id: 'l', a: 's', b: 'x', aPort: 'Gi2/0/5', bPort: 'eth0' } as Link;
    const d = sw({ stack: 2 });
    expect(plate({ links: [link] }, d, 1).used).toBe(0);
    expect(plate({ links: [link] }, d, 2).used).toBe(1);
    expect(plate({ links: [link] }, d, 2).strays).toHaveLength(0);
    expect(plate({ links: [link] }, sw()).strays).toHaveLength(1);
  });
  it('ignores the stack field on anything that is not a switch', () => {
    expect(portNames(sw({ kind: 'firewall', stack: 4 }))).toHaveLength(52);
  });
});

describe('uplink module', () => {
  const fiber = sw({ ports: { copper: 0, sfp: 0, sfpPlus: 48, qsfp: 0, module: 8 } });
  it('puts front fiber in slot 0 and the module in slot 1', () => {
    const names = portNames(fiber);
    expect([names[0], names[47], names[48], names[55]]).toEqual(['Te1/0/1', 'Te1/0/48', 'Te1/1/1', 'Te1/1/8']);
    expect(portMedia(fiber, 'Te1/1/8')).toEqual({ media: 'sfp', max: '10g' });
    expect(freePorts(fiber, [])[0]).toBe('Te1/0/1');
    expect(plate({ links: [] }, fiber).rows).toHaveLength(1);
  });
  it('never repeats a name when copper and a module are mixed', () => {
    const names = portNames(sw({ ports: { copper: 24, sfp: 0, sfpPlus: 4, qsfp: 0, module: 8 } }));
    expect(new Set(names).size).toBe(names.length);
  });
  it('ships the four all-fiber presets and no edge router', () => {
    expect(PORT_PRESETS.filter((p) => p.ports.module)).toHaveLength(4);
    expect(PORT_PRESETS.some((p) => /edge/i.test(p.label))).toBe(false);
  });
});

describe('uplink modules', () => {
  const access = (uplink: string) => sw({ ports: withUplink({ copper: 48, sfp: 0, sfpPlus: 4, qsfp: 0 }, uplink) });
  it('never offers more than eight ports', () => {
    for (const u of Object.values(UPLINKS)) expect(u.banks.reduce((n, b) => n + b.n, 0)).toBeLessThanOrEqual(8);
  });
  it('numbers a mixed module straight across and caps each half', () => {
    const d = access('4x10+4x25');
    expect(portNames(d).slice(48)).toEqual(['Te1/1/1', 'Te1/1/2', 'Te1/1/3', 'Te1/1/4', 'Twe1/1/5', 'Twe1/1/6', 'Twe1/1/7', 'Twe1/1/8']);
    expect(portMedia(d, 'Te1/1/4').max).toBe('10g');
    expect(portMedia(d, 'Twe1/1/5').max).toBe('25g');
    expect(plate({ links: [] }, d).rows.flat().flatMap((b) => b.ports.map((p) => p.label)).slice(48)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  });
  it('only ever offers 40G as a pair', () => {
    for (const u of Object.values(UPLINKS)) for (const b of u.banks) if (b.cls === 'u40g') expect(b.n).toBe(2);
  });
  it('keeps every module on one rack unit', () => {
    for (const key of Object.keys(UPLINKS)) expect(plate({ links: [] }, access(key)).rows).toHaveLength(1);
  });
  it('reads older port counts as a module and keeps their names', () => {
    expect(uplinkKey({ copper: 48, sfp: 0, sfpPlus: 4, qsfp: 0 })).toBe('4x10');
    expect(uplinkKey({ copper: 24, sfp: 4, sfpPlus: 4, qsfp: 4 })).toBe('custom');
    expect(portNames(access('4x10')).slice(48)).toEqual(portNames(sw()).slice(48));
  });
});
