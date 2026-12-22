import { KINDS, portList, portNames, stackSize, uplinkOf } from './catalog';
import type { Device, DeviceKind, Diagram, Link, PortConfig } from './types';

/** Devices that open as a sheet: a faceplate for gear, a handoff list for a carrier cloud. */
const PLATES = new Set<DeviceKind>(['switch', 'l3', 'router', 'firewall', 'cloud']);
export const hasFaceplate = (d?: Device) => !!d && PLATES.has(d.kind);

export interface PlatePort { name: string; label: string; link?: Link }
export interface PlateBank {
  title: string;
  jack: 'rj' | 'sfp' | 'qsfp';
  ports: PlatePort[];
  /** Interface names on the silkscreen instead of plain numbers, so columns are wider. */
  named: boolean;
  width: number;
}
export interface Plate {
  /** Port banks, split over as many rack units as they need. */
  rows: PlateBank[][];
  used: number;
  total: number;
  model: string;
  /** "L2 switch · 24 × 1G · 4 × SFP+" */
  spec: string;
  /** Which management block is drawn: LED, USB and console layout. */
  block: 'a' | 'b' | 'c' | 'd';
  /** Narrower SFP cages on a 48-SFP plate. */
  slim: boolean;
  logo: boolean;
  art: boolean;
  /** Links on ports this device no longer has (its port count was lowered). */
  strays: Link[];
}

/** Room for ports on one rack unit, between the management block and the vents (px at full size). */
const ROW_MAX = 950, BODY = 1146, BANK_GAP = 29;
const NONE: PortConfig = { copper: 0, sfp: 0, sfpPlus: 0, qsfp: 0 };

const bankWidth = (n: number, col: number) => {
  const cols = Math.ceil(n / 2), groups = Math.ceil(n / 12);
  return cols * col + (cols - groups) * 4 + (groups - 1) * 12;
};

/** This device's end of a link. */
export const nearPort = (l: Link, dev: string) => (l.a === dev ? l.aPort : l.bPort);
export const farEnd = (l: Link, dev: string) => (l.a === dev ? { id: l.b, port: l.bPort } : { id: l.a, port: l.aPort });

/** A made-up PATCHBAY model from the port counts; the Model field wins when it is filled in. */
export function plateModel(dev: Device): string {
  if (dev.model?.trim()) return dev.model.trim();
  const { copper, sfp, sfpPlus, qsfp } = dev.ports ?? NONE;
  const router = dev.kind === 'router';
  const uplinks = uplinkOf(dev.ports)?.banks.reduce((n, b) => n + b.n, 0) ?? 0;
  const parts: [number, string][] = [[copper, ''], [uplinks, 'U'], [sfp, 'S'], [sfpPlus, router ? 'M' : 'X'], [dev.ports?.module ?? 0, 'X'], [qsfp, 'Q']];
  const have = parts.filter(([n]) => n);
  const series = router ? 'R' : dev.kind === 'firewall' ? 'F' : !copper ? 'D' : dev.kind === 'l3' ? 'C' : 'S';
  return `PB-${series}${have.map(([n, s]) => n + s).join('-') || '0'}`;
}

/** One member's plate. Totals count that member; `strays` are judged against the whole device. */
export function plate(d: Pick<Diagram, 'links'>, dev: Device, member = 1): Plate {
  const c = dev.ports ?? NONE;
  const router = dev.kind === 'router', fw = dev.kind === 'firewall';
  const mine = d.links.filter((l) => !l.tunnel && (l.a === dev.id || l.b === dev.id));
  const at = new Map(mine.map((l) => [nearPort(l, dev.id), l]));
  const list = portList(dev).filter((p) => p.member === member);
  const slim = c.sfp >= 48 || c.sfpPlus >= 48;
  const defs: [number, PlateBank['jack'], string, string][] = [
    [c.copper, 'rj', '1G copper', '1G'],
    [c.sfp, 'sfp', '1G SFP', 'SFP'],
    [c.sfpPlus, 'sfp', router ? (c.sfpPlus >= 4 ? 'Twe / Te / Gi · 25 · 10 · 1G' : 'Twe / Te / Gi') : '10G SFP+', router ? 'multi-rate SFP' : dev.kind === 'firewall' ? 'SFP+' : c.copper ? 'SFP+' : '10G SFP+'],
    [c.module ?? 0, 'sfp', 'Uplink SFP+', 'SFP+ uplink'],
    [c.qsfp, 'qsfp', '40/100G QSFP', '100G QSFP'],
  ];
  const order = ['copper', 'sfp', 'sfpPlus', 'module', 'qsfp'];
  const up = uplinkOf(c);
  for (const b of up?.banks ?? []) {
    const forty = b.cls === 'u40g';
    defs.push([b.n, forty ? 'qsfp' : 'sfp', `${b.speed} ${forty ? 'QSFP+' : b.cls === 'u25g' ? 'SFP28' : b.cls === 'u10g' ? 'SFP+' : 'SFP'}`, `${b.speed} uplink`]);
    order.push(b.cls);
  }
  const banks: PlateBank[] = [];
  let i = 0;
  for (const [b0, [n, jack, title]] of defs.entries()) {
    if (!n) continue;
    const start = i;
    const slice = list.filter((p) => p.cls === order[b0]).map((p) => p.name);
    i += n;
    // A big router bank prints port numbers only; the slot goes in its title.
    const named = router && n <= 16;
    const ports = slice.map((name, k) => ({
      name, link: at.get(name),
      // Module ports keep their own numbers, which run on across the two halves of a mixed module.
      label: order[b0].startsWith('u') ? name.split('/').pop()! : router ? (named ? (jack === 'rj' ? name : name.replace(/^[A-Za-z]+/, '')) : String(k)) : fw ? String(start + k + 1) : String(k + 1),
    }));
    // Module cages sit a little tighter so 48 copper ports and any module share one rack unit.
    const col = order[b0].startsWith('u') ? (jack === 'qsfp' ? 40 : 30) : Math.max(jack === 'rj' ? 26 : jack === 'qsfp' ? 44 : slim ? (c.module ? 28 : 29) : 34, named ? 40 : 0);
    banks.push({ jack, ports, named, title: router && !named ? `${title} · ${slice[0].replace(/\d+$/, 'x')}` : title, width: bankWidth(n, col) });
  }
  const rows: PlateBank[][] = [];
  let w = Infinity, widest = 0;
  for (const b of banks) {
    if (w + BANK_GAP + b.width > ROW_MAX) { rows.push([b]); w = b.width; } else { rows[rows.length - 1].push(b); w += BANK_GAP + b.width; }
    widest = Math.max(widest, w);
  }
  const side = (BODY - 24 - widest) / 2, tail = router || fw ? 230 : 104;
  const kind = KINDS[dev.kind].label;
  return {
    rows, slim, total: list.length, used: list.filter((x) => at.has(x.name)).length,
    model: plateModel(dev),
    spec: [kind, ...defs.filter(([n]) => n).map(([n, , , s]) => `${n} × ${s}`)].join(' · '),
    block: fw || (!router && !c.copper) ? 'd' : router ? (c.copper + c.sfp + c.sfpPlus + c.qsfp > 4 ? 'c' : 'a') : dev.kind === 'l3' ? 'c' : c.copper >= 48 ? 'b' : 'a',
    logo: side >= 200, art: side - tail - 10 >= 190,
    strays: stackSize(dev) >= member ? mine.filter((l) => !portNames(dev).includes(nearPort(l, dev.id))) : [],
  };
}
