import { describe, expect, it } from 'vitest';
import { tracePath } from './model/path';
import type { DeviceKind, Diagram } from './model/types';

const dev = (id: string, kind: DeviceKind) => ({ id, kind, x: 0, y: 0, hostname: id, ip: '' });
const link = (a: string, b: string, tunnel?: string) => ({ id: `${a}-${b}${tunnel ?? ''}`, a, b, tunnel });
const make = (devices: ReturnType<typeof dev>[], links: ReturnType<typeof link>[]) => ({ devices, links }) as unknown as Diagram;

describe('tracePath', () => {
  const d = make(
    [dev('pc', 'endpoint'), dev('sw', 'switch'), dev('c1', 'l3'), dev('c2', 'l3'), dev('fw', 'firewall'), dev('srv', 'server'), dev('x', 'router')],
    [link('pc', 'sw'), link('sw', 'c1'), link('sw', 'c2'), link('c1', 'fw'), link('c2', 'fw'), link('sw', 'srv'), link('srv', 'x'), link('pc', 'x', 'tun')],
  );
  it('lights every equal-length route', () => {
    const t = tracePath(d, 'pc', 'fw')!;
    expect(t.hops).toBe(3);
    expect(t.links.sort()).toEqual(['c1-fw', 'c2-fw', 'pc-sw', 'sw-c1', 'sw-c2']);
  });
  it('never passes through a server, and ignores tunnels', () => {
    expect(tracePath(d, 'pc', 'x')).toBeNull();
  });
  it('can end on a server', () => {
    expect(tracePath(d, 'pc', 'srv')!.links).toEqual(['pc-sw', 'sw-srv']);
  });
  it('needs two different devices', () => {
    expect(tracePath(d, 'pc', 'pc')).toBeNull();
  });
});
