import type { CableType, Circuit, Device, DeviceKind, Link, PortConfig, Speed, Vlan } from './types';

export interface KindInfo {
  label: string;
  /** Short name used for new hostnames, e.g. "rtr" becomes rtr-01. */
  prefix: string;
  ports?: PortConfig;
  /** Port name family used by this kind. */
  family: 'switch' | 'router' | 'nic' | 'handoff' | 'phone';
  l3: boolean;
  /** End-user devices often use DHCP, so their IP is optional. */
  ipOptional?: boolean;
}

const P = (copper: number, sfp: number, sfpPlus: number, qsfp = 0): PortConfig => ({ copper, sfp, sfpPlus, qsfp });
/** An all-fiber switch: front SFP+ ports plus an uplink module. */
const F = (front: number, module: number): PortConfig => ({ ...P(0, 0, front), module });

export const KINDS: Record<DeviceKind, KindInfo> = {
  router: { label: 'Router', prefix: 'rtr', ports: P(4, 0, 2), family: 'router', l3: true },
  l3: { label: 'L3 switch', prefix: 'core', ports: P(24, 0, 4), family: 'switch', l3: true },
  switch: { label: 'L2 switch', prefix: 'sw', ports: P(24, 0, 4), family: 'switch', l3: false },
  firewall: { label: 'Firewall', prefix: 'fw', ports: P(8, 0, 2), family: 'router', l3: true },
  ap: { label: 'Access point', prefix: 'ap', family: 'nic', l3: false },
  server: { label: 'Server', prefix: 'srv', family: 'nic', l3: false },
  hypervisor: { label: 'Hypervisor host', prefix: 'esx', family: 'nic', l3: false },
  vmwin: { label: 'Windows VM', prefix: 'win', family: 'nic', l3: false },
  vmlinux: { label: 'Linux VM', prefix: 'lnx', family: 'nic', l3: false },
  vmwinsrv: { label: 'Windows Server VM', prefix: 'winsrv', family: 'nic', l3: false },
  vmlinuxsrv: { label: 'Linux Server VM', prefix: 'lnxsrv', family: 'nic', l3: false },
  cloud: { label: 'WAN / ISP cloud', prefix: 'isp', family: 'handoff', l3: true },
  endpoint: { label: 'Endpoint', prefix: 'pc', family: 'nic', l3: false, ipOptional: true },
  camera: { label: 'Camera', prefix: 'cam', family: 'nic', l3: false, ipOptional: true },
  phone: { label: 'IP phone', prefix: 'phone', family: 'phone', l3: false, ipOptional: true },
  printer: { label: 'Printer', prefix: 'prn', family: 'nic', l3: false, ipOptional: true },
  voicegw: { label: 'Voice gateway', prefix: 'vgw', ports: P(2, 0, 0), family: 'router', l3: true },
  wlc: { label: 'WLC', prefix: 'wlc', ports: P(0, 0, 2), family: 'nic', l3: false },
};

/** Virtual machines: their links are vNICs on the host's virtual switch, not cables. */
export const VM_KINDS = new Set<DeviceKind>(['vmwin', 'vmlinux', 'vmwinsrv', 'vmlinuxsrv']);

/** A link with a VM at either end is virtual: drawn dashed, no cable type in Physical. */
export const isVirtual = (l: Pick<Link, 'a' | 'b'>, devices: Map<string, Device>) =>
  VM_KINDS.has(devices.get(l.a)?.kind as DeviceKind) || VM_KINDS.has(devices.get(l.b)?.kind as DeviceKind);

/**
 * Fixed ports for small devices (v0.5.6). End-user gear tops out at two; an AP has its
 * uplink and a console. Servers, hypervisors and server VMs keep the four NIC default.
 */
const FIXED_PORTS: Partial<Record<DeviceKind, string[]>> = {
  ap: ['eth0', 'Console'],
  camera: ['eth0', 'eth1'],
  printer: ['eth0', 'eth1'],
  endpoint: ['eth0', 'eth1'],
  vmwin: ['eth0', 'eth1'],
  vmlinux: ['eth0', 'eth1'],
};

/** End-user devices; everything else counts as network gear (tables, connect-many, tidy). */
export const END_USER = new Set<DeviceKind>(['endpoint', 'phone', 'printer', 'camera', 'vmwin', 'vmlinux']);

/** The device drawer, in groups. */
export const LIBRARY_GROUPS: { label: string; kinds: DeviceKind[] }[] = [
  { label: 'Network', kinds: ['router', 'switch', 'l3', 'firewall', 'ap', 'wlc', 'voicegw', 'cloud'] },
  { label: 'Compute', kinds: ['server', 'hypervisor', 'vmwinsrv', 'vmlinuxsrv', 'vmwin', 'vmlinux'] },
  { label: 'End devices', kinds: ['endpoint', 'phone', 'printer', 'camera'] },
];

/** Every kind the drawer offers, in drawer order. */
export const LIBRARY: DeviceKind[] = LIBRARY_GROUPS.flatMap((g) => g.kinds);

/** Short tile names where the full label would wrap in the compact drawer. */
export const LIBRARY_SHORT: Partial<Record<DeviceKind, string>> = {
  ap: 'AP', voicegw: 'Voice GW', hypervisor: 'Hypervisor',
  vmwinsrv: 'Win Srv VM', vmlinuxsrv: 'Linux Srv VM', vmwin: 'Win VM', vmlinux: 'Linux VM',
};

export const PORT_PRESETS: { label: string; ports: PortConfig }[] = [
  { label: '8-port switch', ports: P(8, 0, 0) },
  { label: '24-port + 4 SFP+', ports: P(24, 0, 4) },
  { label: '48-port + 4 SFP+', ports: P(48, 0, 4) },
  { label: 'All-fiber 24 + 4 SFP+', ports: F(24, 4) },
  { label: 'All-fiber 24 + 8 SFP+', ports: F(24, 8) },
  { label: 'All-fiber 48 + 4 SFP+', ports: F(48, 4) },
  { label: 'All-fiber 48 + 8 SFP+', ports: F(48, 8) },
];

export const PORT_OPTIONS = {
  copper: [0, 4, 8, 12, 24, 48],
  sfp: [0, 4, 8, 24, 48],
  sfpPlus: [0, 2, 4, 8, 24, 48],
  qsfp: [0, 2, 4, 24, 32],
  module: [0, 4, 8],
};

/** Virtual switch ports on a VM's host: vSwitch0/1, vSwitch0/2... */
const vswitchNames = (n: number) => Array.from({ length: n }, (_, i) => `vSwitch0/${i + 1}`);

/** Carrier handoff names: Handoff, Handoff 2, Handoff 3... */
const handoffNames = (n: number) => Array.from({ length: n }, (_, i) => (i ? `Handoff ${i + 1}` : 'Handoff'));

export type UplinkClass = 'u1g' | 'u10g' | 'u25g' | 'u40g';
const UP: Record<UplinkClass, { speed: string; prefix: string }> = {
  u1g: { speed: '1G', prefix: 'Gi' }, u10g: { speed: '1/10G', prefix: 'Te' }, u25g: { speed: '1/10/25G', prefix: 'Twe' }, u40g: { speed: '40G', prefix: 'Fo' },
};
export interface Uplink { label: string; banks: { n: number; cls: UplinkClass; speed: string }[] }
const bank = (n: number, cls: UplinkClass, speed = UP[cls].speed) => ({ n, cls, speed });
const module = (...banks: Uplink['banks']): Uplink => ({ label: banks.map((b) => `${b.n} × ${b.speed}`).join(' + '), banks });
/** Real uplink module layouts for access switches: one per switch, eight ports at most. */
export const UPLINKS: Record<string, Uplink> = {
  '2x1+2x10': module(bank(2, 'u1g'), bank(2, 'u10g')),
  '4x1+4x10': module(bank(4, 'u1g'), bank(4, 'u10g')),
  '4x10': module(bank(4, 'u10g')),
  '8x10': module(bank(8, 'u10g')),
  '2x25': module(bank(2, 'u25g')),
  '4x25': module(bank(4, 'u25g')),
  '8x25': module(bank(8, 'u25g')),
  '4x10+4x25': module(bank(4, 'u10g'), bank(4, 'u25g')),
  // 40G only ever comes as a pair.
  '2x40': module(bank(2, 'u40g')),
};
export const uplinkOf = (p?: PortConfig): Uplink | undefined => (p?.uplink && Object.hasOwn(UPLINKS, p.uplink) ? UPLINKS[p.uplink] : undefined);

/** What the module dropdown shows: a key, '' for none, or 'custom' for port counts no real module has. */
export function uplinkKey(p: PortConfig): string {
  if (uplinkOf(p)) return p.uplink!;
  const { copper, sfp, sfpPlus, qsfp, module: mod = 0 } = p;
  // Before modules, a copper switch kept its uplinks in the SFP+ count; a fiber one keeps them in `module`.
  const n = copper ? sfpPlus + mod : mod;
  if ((copper && sfp) || qsfp) return 'custom';
  return n === 0 ? '' : n === 4 ? '4x10' : n === 8 ? '8x10' : 'custom';
}

/** Fit a module, replacing whatever uplinks the switch had. */
export function withUplink(p: PortConfig, key: string): PortConfig {
  const fiber = !p.copper;
  return { copper: p.copper, sfp: fiber ? p.sfp : 0, sfpPlus: fiber ? p.sfpPlus : 0, qsfp: 0, ...(key ? { uplink: key } : {}) };
}

export const MAX_STACK = 8;
export const isSwitchKind = (k: DeviceKind) => k === 'switch' || k === 'l3';
/** How many members a device has: 1 unless it is a stacked switch. */
export const stackSize = (d: Device) => (isSwitchKind(d.kind) ? Math.min(MAX_STACK, Math.max(1, d.stack ?? 1)) : 1);

export type PortClass = 'copper' | 'sfp' | 'sfpPlus' | 'module' | 'qsfp' | UplinkClass;
export interface PortInfo { name: string; cls: PortClass; member: number }

/**
 * Every port of a device with a port config. A stack lists each class across all its members before the
 * next class, so access ports on member 2 are handed out before anyone's uplinks.
 */
export function portList(d: Device): PortInfo[] {
  if (!d.ports) return [];
  const router = KINDS[d.kind].family === 'router';
  const { copper, sfp, sfpPlus, qsfp, module = 0 } = d.ports;
  const out: PortInfo[] = [];
  const run = (cls: PortClass, n: number, name: (member: number, i: number) => string) => {
    for (let m = 1; m <= stackSize(d); m++) for (let i = 0; i < n; i++) out.push({ name: name(m, i), cls, member: m });
  };
  if (router) {
    run('copper', copper, (_, i) => `Gi0/0/${i}`);
    run('sfp', sfp, (_, i) => `Gi0/1/${i}`);
    run('sfpPlus', sfpPlus, (_, i) => `Te0/2/${i}`);
    run('qsfp', qsfp, (_, i) => `Hu0/3/${i}`);
  } else {
    // With an uplink module and no copper, the front fiber is slot 0 and the module slot 1, as on real gear.
    const up = uplinkOf(d.ports);
    const front = (module || up) && !copper ? 0 : 1;
    run('copper', copper, (m, i) => `Gi${m}/0/${i + 1}`);
    run('sfp', sfp, (m, i) => `Gi${m}/1/${i + 1}`);
    run('sfpPlus', sfpPlus, (m, i) => `Te${m}/${front}/${i + 1}`);
    run('module', module, (m, i) => `Te${m}/1/${(front ? sfpPlus : 0) + i + 1}`);
    run('qsfp', qsfp, (m, i) => `Hu${m}/2/${i + 1}`);
    // Module ports count straight across the module: Te1/1/1-4, then Fo1/1/5-8.
    let at = front ? sfpPlus + module : module;
    for (const b of up?.banks ?? []) {
      const from = at;
      run(b.cls, b.n, (m, i) => `${UP[b.cls].prefix}${m}/1/${from + i + 1}`);
      at += b.n;
    }
  }
  return out;
}

/** All port names a device offers. WAN/ISP clouds start with two and grow (see freePorts). */
export function portNames(d: Device): string[] {
  const info = KINDS[d.kind];
  if (info.family === 'handoff') return handoffNames(2);
  if (info.family === 'phone') return ['SW', 'PC'];
  const fixed = FIXED_PORTS[d.kind];
  if (fixed) return fixed;
  if (!d.ports) return ['eth0', 'eth1', 'eth2', 'eth3'];
  return portList(d).map((p) => p.name);
}

/**
 * Ports still free on `d`. With `peer` a VM (and `d` its host), the host side is a virtual
 * switch port instead of a NIC, and like a carrier cloud it always offers one more.
 */
export function freePorts(d: Device, links: Link[], except?: string, peer?: Device): string[] {
  const used = new Set<string>();
  for (const l of links) {
    if (l.id === except) continue;
    if (l.a === d.id) used.add(l.aPort);
    if (l.b === d.id) used.add(l.bPort);
  }
  // A carrier cloud never runs out: it always offers one more handoff than it has in use.
  if (peer && VM_KINDS.has(peer.kind) && !VM_KINDS.has(d.kind)) {
    const nums = [...used].map((p) => /^vSwitch0\/(\d+)$/.exec(p)).filter(Boolean).map((m) => Number(m![1]));
    return vswitchNames(Math.max(0, ...nums) + 1).filter((p) => !used.has(p));
  }
  const names = KINDS[d.kind].family === 'handoff' ? handoffNames(Math.max(2, used.size + 1)) : portNames(d);
  return names.filter((p) => !used.has(p));
}

export const CABLES: Record<CableType, { label: string; fiber: boolean }> = {
  copper: { label: 'Copper (Cat5e/6/6a)', fiber: false },
  sm: { label: 'Single-mode OS1/OS2', fiber: true },
  om12: { label: 'Multimode OM1/OM2', fiber: true },
  om34: { label: 'Multimode OM3/OM4', fiber: true },
  om5: { label: 'Multimode OM5', fiber: true },
  dac: { label: 'DAC', fiber: false },
};

export const SPEEDS: Record<Speed, { label: string; width: number }> = {
  '1g': { label: '1G', width: 3 },
  '10g': { label: '10G', width: 5 },
  '25g': { label: '25G', width: 6 },
  '40g': { label: '40G', width: 7 },
  '100g': { label: '100G', width: 8 },
};

/** VLAN palette tuned to read in light and dark mode. */
export const VLAN_PALETTE = ['#7FA6DB', '#A594D6', '#DDB070', '#5FB0B4', '#D695B4', '#9CC57E', '#DB918C', '#86C3DC', '#BC98D4', '#C2C46E'];

export const DEFAULT_VLANS: Vlan[] = [
  { id: 10, name: 'Users', color: '#7FA6DB' },
  { id: 20, name: 'Voice', color: '#A594D6' },
  { id: 30, name: 'IoT', color: '#DDB070' },
  { id: 99, name: 'Mgmt', color: '#5FB0B4' },
];

export const EMPTY_CIRCUIT: Circuit = {
  provider: '', circuitId: '', type: '', bandwidth: '', publicIp: '', handoff: '', support: '',
};

/** A link is routed by default when both ends are layer 3 devices. */
export function suggestMode(a: Device, b: Device): 'routed' | 'access' {
  return KINDS[a.kind].l3 && KINDS[b.kind].l3 ? 'routed' : 'access';
}

export function isWan(link: Link, devices: Map<string, Device>): boolean {
  return devices.get(link.a)?.kind === 'cloud' || devices.get(link.b)?.kind === 'cloud';
}
