import type { Device, DeviceKind, Diagram, Link, Overlay, TunnelTopo, TunnelType } from './types';

/** Multipoint types keep one interface per device for the whole overlay (mGRE, nve, wg); the others take one per tunnel. */
export const TUNNELS: Record<TunnelType, { label: string; prefix: string; start: number; multipoint: boolean; color: string }> = {
  gre: { label: 'GRE', prefix: 'Tunnel', start: 0, multipoint: false, color: '#5E9DB3' },
  ipsec: { label: 'IPsec', prefix: 'Tunnel', start: 0, multipoint: false, color: '#69A88C' },
  dmvpn: { label: 'DMVPN', prefix: 'Tunnel', start: 0, multipoint: true, color: '#9480CC' },
  vxlan: { label: 'VXLAN', prefix: 'nve', start: 1, multipoint: true, color: '#C87DA0' },
  wireguard: { label: 'WireGuard', prefix: 'wg', start: 0, multipoint: true, color: '#CC9A5B' },
};
export const TUNNEL_TYPES = Object.keys(TUNNELS) as TunnelType[];
export const TOPOS: Record<TunnelTopo, string> = { p2p: 'Point-to-point', hub: 'Hub-and-spoke', mesh: 'Mesh' };

/** Devices that can end a tunnel. */
export const TUNNEL_KINDS = new Set<DeviceKind>(['router', 'firewall', 'l3']);
export const canTunnel = (d?: Device) => !!d && TUNNEL_KINDS.has(d.kind);

export const overlayOf = (d: Pick<Diagram, 'overlays'>, l: Pick<Link, 'tunnel'>): Overlay | undefined =>
  l.tunnel ? (d.overlays ?? []).find((o) => o.id === l.tunnel) : undefined;
export const overlayLinks = (d: Pick<Diagram, 'links'>, id: string) => d.links.filter((l) => l.tunnel === id);
export const overlayColor = (o?: Overlay) => o?.color ?? TUNNELS[o?.type ?? 'gre'].color;

/** "IPsec · Vendor VPN", or just the name when it already says the type. */
export const overlayTitle = (o: Overlay) => (o.name.toLowerCase().includes(TUNNELS[o.type].label.toLowerCase()) ? o.name : `${TUNNELS[o.type].label} · ${o.name}`);

/** The devices in an overlay: whatever its tunnels touch, hub first. */
export function overlaySites(d: Pick<Diagram, 'links' | 'overlays'>, id: string): string[] {
  const out = new Set<string>();
  const o = d.overlays?.find((x) => x.id === id);
  if (o?.topo === 'hub' && o.hub) out.add(o.hub);
  for (const l of overlayLinks(d, id)) { out.add(l.a); out.add(l.b); }
  return [...out];
}

/** Which devices should be joined for a set of sites. The hub is always the first end. */
export function tunnelPairs(topo: TunnelTopo, sites: string[], hub?: string): [string, string][] {
  if (topo === 'hub') return sites.filter((s) => s !== hub).map((s) => [hub!, s]);
  const out: [string, string][] = [];
  for (let i = 0; i < sites.length; i++) for (let j = i + 1; j < sites.length; j++) out.push([sites[i], sites[j]]);
  return topo === 'p2p' ? out.slice(0, 1) : out;
}

/** The tunnel interface a device uses next: the overlay's own one for multipoint types, else the next free number. */
export function tunnelIf(links: Link[], dev: string, o: Pick<Overlay, 'id' | 'type'>): string {
  const t = TUNNELS[o.type];
  const mine = links.filter((l) => l.tunnel && (l.a === dev || l.b === dev));
  const name = (l: Link) => (l.a === dev ? l.aPort : l.bPort);
  if (t.multipoint) { const own = mine.find((l) => l.tunnel === o.id); if (own) return name(own); }
  const used = new Set(mine.map(name));
  for (let i = t.start; ; i++) if (!used.has(t.prefix + i)) return t.prefix + i;
}

const pairKey = (a: string, b: string) => [a, b].sort().join('|');

/** Add the tunnels missing between `pairs`; the ones that exist stay as they are. */
export function addTunnels(links: Link[], o: Overlay, pairs: [string, string][], newId: () => string): Link[] {
  const have = new Set(links.filter((l) => l.tunnel === o.id).map((l) => pairKey(l.a, l.b)));
  const out = [...links];
  for (const [a, b] of pairs) {
    if (a === b || have.has(pairKey(a, b))) continue;
    have.add(pairKey(a, b));
    out.push({
      id: newId(), a, b, aPort: tunnelIf(out, a, o), bPort: tunnelIf(out, b, o), tunnel: o.id,
      mode: 'routed', vlans: [], cable: 'copper', speed: '1g',
    });
  }
  return out;
}

/** The carrier cloud a site reaches first over its cables, or undefined when there is none or it is a tie. */
export function nearestCloud(d: Pick<Diagram, 'devices' | 'links'>, from: string): string | undefined {
  const kind = new Map(d.devices.map((x) => [x.id, x.kind]));
  const seen = new Set([from]);
  let edge = [from];
  while (edge.length) {
    const next: string[] = [];
    const E = new Set(edge);
    for (const l of d.links) {
      if (l.tunnel) continue;
      for (const [me, o] of [[l.a, l.b], [l.b, l.a]]) if (E.has(me) && !seen.has(o)) { seen.add(o); next.push(o); }
    }
    const clouds = next.filter((x) => kind.get(x) === 'cloud');
    if (clouds.length) return clouds.length === 1 ? clouds[0] : undefined;
    edge = next;
  }
  return undefined;
}

/** Best guess for the hub: a name that says so, else the device highest on the page. */
export function guessHub(devs: Device[]): string | undefined {
  const named = devs.find((x) => /(^|[-_.])(hq|hub|head|main|dc)\d*([-_.]|$)/i.test(x.hostname));
  return (named ?? [...devs].sort((a, b) => a.y - b.y || a.x - b.x)[0])?.id;
}

export function overlayName(d: Pick<Diagram, 'overlays'>, type: TunnelType): string {
  const taken = new Set((d.overlays ?? []).map((o) => o.name));
  const base = `${TUNNELS[type].label} overlay`;
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
}

/** Keep overlays honest after any edit: none without tunnels, a hub that exists, underlays that still exist. */
export function cleanOverlays<T extends Pick<Diagram, 'devices' | 'links' | 'overlays'>>(d: T): T {
  if (!d.overlays?.length) return d;
  const kind = new Map(d.devices.map((x) => [x.id, x.kind]));
  const overlays = d.overlays.flatMap((o) => {
    const sites = overlaySites({ links: d.links, overlays: [] }, o.id);
    if (!sites.length) return [];
    const via = Object.fromEntries(Object.entries(o.via ?? {}).filter(([s, c]) => sites.includes(s) && kind.get(c) === 'cloud'));
    const hub = o.topo === 'hub' ? (o.hub && sites.includes(o.hub) ? o.hub : sites[0]) : undefined;
    return [{ ...o, via, hub }];
  });
  return { ...d, overlays };
}

/** Tunnels are drawn on top of a network, not part of it: layout works on the cables alone. */
export const withoutTunnels = (d: Diagram): Diagram => (d.links.some((l) => l.tunnel) ? { ...d, links: d.links.filter((l) => !l.tunnel) } : d);
