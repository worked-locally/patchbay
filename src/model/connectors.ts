import type { Connector, Device, Item } from './types';

/** Only notes and shapes (and devices) can end a connector; zones cannot. */
export const connectable = (it: Item) => it.type === 'note' || it.type === 'shape';

/** Drop connectors whose ends are gone. */
export function liveConnectors(list: Connector[] | undefined, devices: Device[], items: Item[] | undefined): Connector[] {
  if (!list?.length) return [];
  const ids = new Set([...devices.map((x) => x.id), ...(items ?? []).filter(connectable).map((x) => x.id)]);
  return list.filter((c) => c.a !== c.b && ids.has(c.a) && ids.has(c.b));
}

/** Keep only well-formed connectors from a file. */
export function readConnectors(raw: unknown): Connector[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((c): c is Connector => !!c && typeof c === 'object' && typeof c.id === 'string' && typeof c.a === 'string' && typeof c.b === 'string');
}
