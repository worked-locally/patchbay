import { effectiveBundles } from '../geometry/bundles';
import { useStore } from '../store';
import { SPEEDS } from '../model/catalog';

const attr = (n: string, id: string) => `[${n}="${id}"]`;

export function TraceTool() {
  const tool = useStore((s) => s.tool);
  const lens = useStore((s) => s.lens);
  const sel = useStore((s) => s.selection);
  const d = useStore((s) => s.diagram);
  // Presentation and print draw the same canvas, so the dimming must not follow them there.
  const away = useStore((s) => s.presenting || s.printOpen);
  if (tool !== 'trace' || lens !== 'logical' || away) return null;
  const loom = sel?.type === 'bundle' ? effectiveBundles(d).find((b) => b.id === sel.id) : undefined;
  const dev = sel?.type === 'devices' ? sel.ids[0] : undefined;
  const links = d.links.filter((l) => (sel?.type === 'link' && l.id === sel.id) || loom?.links.includes(l.id) || (!!dev && (l.a === dev || l.b === dev)));
  if (!links.length) return <div className="hint panel">{dev ? 'Nothing is cabled to that device. ' : ''}Click a device or a cable to see what it connects. Esc to leave.</div>;
  const devs = [...new Set(links.flatMap((l) => [l.a, l.b]))];
  // A traced device's cables may be folded into looms: light those too.
  const looms = loom ? [loom] : dev ? effectiveBundles(d).filter((b) => b.links.some((x) => links.some((l) => l.id === x))) : [];
  const lit = [...devs.map((id) => attr('data-dev', id)), ...links.map((l) => attr('data-link', l.id)), ...looms.map((b) => attr('data-loom', b.id))];
  const root = '.app [data-world]';
  const css = `${root} > * { transition: opacity .25s; }
${root} > :is([data-dev],[data-link],[data-loom],[data-tag],[data-conn]) { opacity: .14 !important; }
${root} > [data-item] { opacity: .45; }
${lit.map((s) => `${root} > ${s}`).join(',')}, ${links.map((l) => `${root} > ${attr('data-tag', l.id)}`).join(',')} { opacity: 1 !important; }
${devs.map((id) => `${root} > g[transform]${attr('data-dev', id)}`).join(',')} { filter: drop-shadow(0 0 7px var(--accent)) drop-shadow(0 0 3px var(--accent)); }`;
  const name = (id: string) => d.devices.find((x) => x.id === id)?.hostname || 'device';
  const info = (l: (typeof links)[number]) => [l.tunnel ? 'Tunnel' : l.mode === 'trunk' ? `Trunk · VLANs ${l.vlans.join(', ')}` : l.mode === 'access' ? `Access · VLAN ${l.vlans.join(', ')}` : l.mode === 'routed' ? `Routed${l.subnet ? ' · ' + l.subnet : ''}` : l.mode, SPEEDS[l.speed]?.label].filter(Boolean).join(' · ');
  // A loom can fan out to several devices: keep the shared end on the left and name each far end.
  const first = links[0];
  const near = dev ?? (links.every((l) => l.a === first.a || l.b === first.a) ? first.a : first.b);
  const far = [...new Set(links.map((l) => (l.a === near ? l.b : l.a)))];
  return (
    <>
      <style>{css}</style>
      <div className="trace-card panel" role="status">
        <div className="trace-head">{name(near)} <span>↔</span> {far.length > 1 ? `${far.length} devices` : name(far[0])}{links.length > 1 && <em>{links.length} links</em>}</div>
        {links.map((l) => {
          const flip = l.a !== near;
          return (
            <div className="trace-row" key={l.id}>
              <code>{flip ? l.bPort : l.aPort}</code><i /><code>{flip ? l.aPort : l.bPort}</code>
              <small>{far.length > 1 && <b>{name(flip ? l.a : l.b)} · </b>}{info(l)}</small>
            </div>
          );
        })}
      </div>
    </>
  );
}
