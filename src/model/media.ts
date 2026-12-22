import { CABLES, isVirtual, KINDS, portList, SPEEDS } from './catalog';
import type { CableType, Device, Link, Speed } from './types';

/**
 * What a port physically takes. Only gear with a port config is judged: server and PC NICs,
 * phone ports and carrier handoffs could be anything, so they stay open.
 */
export interface PortMedia { media: 'rj45' | 'sfp' | 'any'; max: Speed }
const ANY: PortMedia = { media: 'any', max: '100g' };
const ORDER = Object.keys(SPEEDS) as Speed[];

export function portMedia(d: Device | undefined, port: string): PortMedia {
  if (!d || !KINDS[d.kind].ports || !d.ports) return ANY;
  const cls = portList(d).find((p) => p.name === port)?.cls;
  if (!cls) return ANY;
  if (cls === 'copper') return { media: 'rj45', max: '1g' };
  if (cls === 'sfp' || cls === 'u1g') return { media: 'sfp', max: '1g' };
  if (cls === 'u10g') return { media: 'sfp', max: '10g' };
  if (cls === 'u25g') return { media: 'sfp', max: '25g' };
  if (cls === 'u40g') return { media: 'sfp', max: '40g' };
  // A router's SFP+ slots are multi-rate once it has four or more, as its faceplate says.
  if (cls === 'sfpPlus') return { media: 'sfp', max: d.kind === 'router' && d.ports.sfpPlus >= 4 ? '25g' : '10g' };
  return { media: 'sfp', max: cls === 'module' ? '10g' : '100g' };
}

type Ends = Pick<Link, 'a' | 'b' | 'aPort' | 'bPort' | 'tunnel'>;
const ends = (l: Ends, devs: Map<string, Device>) => [portMedia(devs.get(l.a), l.aPort), portMedia(devs.get(l.b), l.bPort)];

/** Cables this link can use: an RJ45 jack at either end means copper. SFP takes fiber, DAC or an RJ45 module. */
export function allowedCables(l: Ends, devs: Map<string, Device>): CableType[] {
  return ends(l, devs).some((p) => p.media === 'rj45') ? ['copper'] : (Object.keys(CABLES) as CableType[]);
}

/** Speeds up to what the slower port can do. */
export function allowedSpeeds(l: Ends, devs: Map<string, Device>): Speed[] {
  const max = Math.min(...ends(l, devs).map((p) => ORDER.indexOf(p.max)));
  return ORDER.slice(0, max + 1);
}

/** What is wrong with a link as it stands (older files, or a port config changed afterwards). */
export function mediaProblem(l: Link, devs: Map<string, Device>): { cable?: string; speed?: string } {
  if (l.tunnel || isVirtual(l, devs)) return {};
  const cable = !allowedCables(l, devs).includes(l.cable), speed = !allowedSpeeds(l, devs).includes(l.speed);
  return {
    ...(cable ? { cable: 'An RJ45 port only takes copper. Change the port or the cable.' } : {}),
    ...(speed ? { speed: `These ports top out at ${SPEEDS[allowedSpeeds(l, devs).at(-1)!].label}.` } : {}),
  };
}

/** After a link moves to another port, bring its cable and speed within what the new ports take. */
export function fitMedia(l: Link, devs: Map<string, Device>): Link {
  if (l.tunnel || isVirtual(l, devs)) return l;
  const cables = allowedCables(l, devs), speeds = allowedSpeeds(l, devs);
  return { ...l, cable: cables.includes(l.cable) ? l.cable : cables[0], speed: speeds.includes(l.speed) ? l.speed : speeds.at(-1)! };
}
