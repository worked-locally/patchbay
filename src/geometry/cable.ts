import type { CableStyle, DeviceKind, Link, RouteStyle } from '../model/types';
import { TIER } from './arrange';

/** Auto style: a cable from a switch-tier device (or anything above) down to an AP, server, phone or PC runs as a right-angle bus; the rest curve. */
export function autoRoute(ka?: DeviceKind, kb?: DeviceKind): RouteStyle {
  if (!ka || !kb) return 'curved';
  const lo = Math.min(TIER[ka], TIER[kb]), hi = Math.max(TIER[ka], TIER[kb]);
  return lo <= 4 && hi >= 5 ? 'orth' : 'curved';
}

/** The route a link is drawn with: its own override, else the project's cable style. */
export function linkRoute(style: CableStyle | undefined, l: Pick<Link, 'route'>, ka?: DeviceKind, kb?: DeviceKind): RouteStyle {
  if (l.route) return l.route;
  const s = style ?? 'auto';
  return s === 'auto' ? autoRoute(ka, kb) : s;
}
