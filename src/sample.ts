import { DEFAULT_VLANS } from './model/catalog';
import type { Device, Diagram, Link } from './model/types';

/** The HQ campus from the design prototype, shown on first run. */
export function sampleDiagram(): Diagram {
  const dev = (id: string, kind: Device['kind'], x: number, y: number, hostname: string, ip: string, extra: Partial<Device> = {}): Device =>
    ({ id, kind, x, y, hostname, ip, ...extra });
  const devices: Device[] = [
    dev('isp', 'cloud', 660, 110, 'ISP · HQ', '203.0.113.1', { circuit: { provider: 'Northwind Fiber', circuitId: 'NWF-44718-DIA', type: 'Fiber DIA', bandwidth: '1 Gbps / 1 Gbps', publicIp: '203.0.113.0/29', handoff: 'Gi0/0/0 copper', support: '800-555-0142' } }),
    dev('fw', 'firewall', 660, 242, 'edge-fw-01', '10.0.99.1', { ports: { copper: 8, sfp: 0, sfpPlus: 2, qsfp: 0 } }),
    dev('core', 'l3', 660, 374, 'core-sw-01', '10.0.99.2', { ports: { copper: 24, sfp: 0, sfpPlus: 4, qsfp: 0 } }),
    dev('acc1', 'switch', 462, 528, 'idf2-sw-01', '10.0.99.12', { ports: { copper: 48, sfp: 0, sfpPlus: 4, qsfp: 0 } }),
    dev('acc2', 'switch', 858, 528, 'idf3-sw-01', '10.0.99.13', { ports: { copper: 24, sfp: 0, sfpPlus: 4, qsfp: 0 } }),
    dev('ap1', 'ap', 352, 682, 'ap-2f-east', '10.0.99.31'),
    dev('srv', 'server', 528, 682, 'nas-01', '10.0.10.20'),
    dev('ap2', 'ap', 770, 682, 'ap-3f-iot', '10.0.99.32'),
    dev('wlc', 'wlc', 946, 682, 'wlc-01', '10.0.99.40', { ports: { copper: 0, sfp: 0, sfpPlus: 2, qsfp: 0 } }),
  ];
  const L = (id: string, a: string, b: string, aPort: string, bPort: string, extra: Partial<Link>): Link =>
    ({ id, a, b, aPort, bPort, mode: 'access', vlans: [10], cable: 'copper', speed: '1g', ...extra });
  const links: Link[] = [
    L('l0', 'isp', 'fw', 'Handoff', 'Gi0/0/0', { mode: 'routed', vlans: [], subnet: '203.0.113.0/29', aIp: '203.0.113.1', bIp: '203.0.113.2' }),
    L('l1', 'fw', 'core', 'Te0/2/0', 'Te1/1/4', { mode: 'routed', vlans: [], subnet: '10.255.0.0/30', aIp: '10.255.0.1', bIp: '10.255.0.2', cable: 'sm', speed: '10g' }),
    L('l2', 'core', 'acc1', 'Te1/1/1', 'Te1/1/1', { mode: 'trunk', vlans: [10, 20, 99], cable: 'om34', speed: '10g' }),
    L('l3', 'core', 'acc2', 'Te1/1/2', 'Te1/1/1', { mode: 'trunk', vlans: [10, 30, 99], cable: 'om34', speed: '10g' }),
    L('l4', 'acc1', 'ap1', 'Gi1/0/39', 'eth0', { mode: 'trunk', vlans: [10, 20] }),
    L('l5', 'acc1', 'srv', 'Gi1/0/45', 'eth0', { vlans: [10] }),
    L('l6', 'acc2', 'ap2', 'Gi1/0/8', 'eth0', { vlans: [30] }),
    L('l7', 'acc2', 'wlc', 'Te1/1/2', 'Te1/1/1', { mode: 'trunk', vlans: [10, 20, 30, 99], cable: 'om34', speed: '10g' }),
  ];
  return { version: 1, name: 'HQ campus', devices, links, vlans: DEFAULT_VLANS.map((v) => ({ ...v })), background: 'dots', gridSize: 22 };
}
