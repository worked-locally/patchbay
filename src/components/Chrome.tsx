import { useId, useLayoutEffect, useRef } from 'react';
import { ICONS } from '../model/icons';
import { LIBRARY, LIBRARY_GROUPS, LIBRARY_SHORT } from '../model/catalog';
import type { ShapeKind, Tool } from '../model/types';
import { SHAPE_LABELS } from '../model/items';
import { useStore } from '../store';
import { canvasApi, DRAG_MIME } from './Canvas';
import { KEYS, tip } from '../ui/shortcuts';

// 20-unit grid, 1.5 stroke.
const TOOL_ICONS: Record<Tool, string> = {
  select: '<path d="M4.500 3.200L16 9.200l-5 1.600-2.300 4.900z" fill="currentColor"/>',
  pan: '<path d="M10 2.500v15M2.500 10h15M7.500 5L10 2.500 12.500 5M7.500 15l2.500 2.500 2.500-2.500M5 7.500L2.500 10 5 12.500M15 7.500l2.500 2.500-2.500 2.500"/>',
  device: '<path d="M10 2.750C15.750 2.750 17.250 4.250 17.250 10S15.750 17.250 10 17.250 2.750 15.750 2.750 10 4.250 2.750 10 2.750zM10 6.500v7M6.500 10h7"/>',
  link: '<path d="M4.500 13.500c0-5.500 11-1.500 11-7"/><circle cx="4.5" cy="15.5" r="2.25" fill="currentColor" stroke="none"/><circle cx="15.5" cy="4.5" r="2.25" fill="currentColor" stroke="none"/>',
  trace: '<path d="M6.500 14.500c4 0 3-9 7-9"/><circle cx="4.5" cy="14.500" r="2"/><circle cx="15.500" cy="5.500" r="2"/><path d="M13.500 13.500l3.750 3.750"/><circle cx="12" cy="12" r="2.5"/>',
  zone: '<rect x="2.75" y="3.75" width="14.5" height="12.5" rx="3.5" stroke-dasharray="3.2 2.4"/><rect x="5.5" y="6.5" width="6" height="2.5" rx="1.25" fill="currentColor" stroke="none"/>',
  shape: '<path d="M11.750 8.110V5a2.250 2.250 0 0 0-2.250-2.250H5A2.250 2.250 0 0 0 2.750 5v4.500A2.250 2.250 0 0 0 5 11.750h3.110"/><circle cx="12.75" cy="12.75" r="4.75"/>',
  note: '<path d="M4.500 6V4.500h11V6M10 4.500v11M7.750 15.500h4.500"/>',
};
export const SHAPE_ICONS: Record<ShapeKind, string> = {
  rect: '<rect x="3.5" y="6" width="17" height="12" rx="2.5"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="2.5"/>',
  circle: '<circle cx="12" cy="12" r="7.5"/>',
  triangle: '<path d="M12 4.5 20 19H4z"/>',
};
const TOOL_INFO: { t: Tool; label: string; key: string }[] = [
  { t: 'select', label: 'Select', key: KEYS.select },
  { t: 'pan', label: 'Pan', key: KEYS.pan },
  { t: 'device', label: 'Add device', key: KEYS.device },
  { t: 'link', label: 'Draw link', key: KEYS.link },
  { t: 'trace', label: 'Trace a cable', key: KEYS.trace },
  { t: 'zone', label: 'Zone (site, building, closet)', key: KEYS.zone },
  { t: 'shape', label: 'Shape', key: KEYS.shape },
  { t: 'note', label: 'Text note', key: KEYS.note },
];

export function Icon({ svg, size = 20, stroke = 1.75, box = 24 }: { svg: string; size?: number; stroke?: number; box?: number }) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${box} ${box}`} fill="none" stroke="currentColor" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

const TABLE_ICON = '<rect x="2.75" y="3.75" width="14.5" height="12.5" rx="3"/><path d="M2.750 8h14.500M2.750 12h14.500M8 8v8.250"/>';

/** Which side the last tool click came from: the brush stroke starts there. Keys paint from the left. */
let inkFromLeft = true;
const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * The active tool's highlight, painted in like one streaky brush stroke from the side you clicked, and wiped
 * off the tool you leave. Reduced motion just swaps it.
 */
function Ink({ on }: { on: boolean }) {
  const rect = useRef<SVGRectElement>(null);
  const disp = useRef<SVGFEDisplacementMapElement>(null);
  const first = useRef(true);
  const fid = 'ink' + useId().replace(/[^\w-]/g, '');
  useLayoutEffect(() => {
    const r = rect.current, dm = disp.current;
    if (!r || !dm) return;
    const put = (x: number, w: number, sc: number) => { r.setAttribute('x', String(x)); r.setAttribute('width', String(Math.max(0, w))); dm.setAttribute('scale', String(sc)); };
    const still = first.current || (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    first.current = false;
    if (still) { put(-12, on ? 64 : 0, 0); return; }
    const L = inkFromLeft, ms = on ? 400 : 280, t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - t0) / ms)), e = easeIO(t);
      if (on) { const w = 64 * e; put(L ? -12 : 52 - w, w, 14 * (1 - t) ** 1.2); }
      else put(-12 + 64 * e, 64, 14 * t);
      if (t < 1) raf = requestAnimationFrame(step);
      else put(-12, on ? 64 : 0, 0);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  return (
    <svg className="ink" viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <filter id={fid} x="-40%" y="-40%" width="180%" height="180%">
          <feTurbulence type="fractalNoise" baseFrequency=".015 .4" numOctaves={2} seed={7} />
          <feDisplacementMap ref={disp} in="SourceGraphic" scale="0" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      <rect ref={rect} x={-12} y={-4} width={0} height={48} fill="var(--accent)" filter={`url(#${fid})`} />
    </svg>
  );
}
const inkSide = (e: React.PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); inkFromLeft = e.clientX < r.left + r.width / 2; };
/** Keyboard tool switches paint from the left. */
export const inkFromKeys = () => { inkFromLeft = true; };

export function Toolbar() {
  const tool = useStore((s) => s.tool);
  const lens = useStore((s) => s.lens);
  // Performance mode drops the painted brush stroke for a plain highlight.
  const perf = useStore((s) => !!s.diagram.perfMode);
  const setTool = useStore((s) => s.setTool);
  const tableOpen = useStore((s) => s.tableOpen);
  const setTableOpen = useStore((s) => s.setTableOpen);
  return (
    <nav className="toolbar panel" aria-label="Tools">
      {TOOL_INFO.filter((x) => x.t !== 'trace' || lens === 'logical').map(({ t, label, key }) => [
        t === 'zone' && <span key="sep" className="tool-sep" aria-hidden="true" />,
        <button key={t} data-tour={`tool-${t}`} className={'tool' + (perf ? '' : ' inked') + (tool === t ? ' on' : '')} aria-pressed={tool === t} {...tip(label, key, 'right')}
          onPointerDown={inkSide} onClick={() => setTool(tool === t && t === 'device' ? 'select' : t)}>
          {!perf && <Ink on={tool === t} />}
          <Icon svg={TOOL_ICONS[t]} box={20} stroke={1.5} />
        </button>,
      ])}
      <span className="tool-sep" aria-hidden="true" />
      <button data-tour="tool-table" className={'tool' + (perf ? '' : ' inked') + (tableOpen ? ' on' : '')} aria-pressed={tableOpen} {...tip('Records', KEYS.table, 'right')}
        onPointerDown={inkSide} onClick={() => setTableOpen(!tableOpen)}>
        {!perf && <Ink on={tableOpen} />}
        <Icon svg={TABLE_ICON} box={20} stroke={1.5} />
      </button>
    </nav>
  );
}

/** Picks the shape the Shape tool draws; open while the tool is on. */
export function ShapePicker() {
  const tool = useStore((s) => s.tool);
  const kind = useStore((s) => s.shapeKind);
  const setKind = useStore((s) => s.setShapeKind);
  if (tool !== 'shape') return null;
  return (
    <div className="shape-fly panel" role="radiogroup" aria-label="Shape">
      {(Object.keys(SHAPE_LABELS) as ShapeKind[]).map((k) => (
        <button key={k} role="radio" aria-checked={kind === k} className={'tool' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>
          <Icon svg={SHAPE_ICONS[k]} size={18} /><span>{SHAPE_LABELS[k]}</span>
        </button>
      ))}
    </div>
  );
}

/** The device placed by the last library click, so the next click stacks under it. */
let lastAdded: { id: string; page: string } | null = null;

export function Library() {
  const open = useStore((s) => s.libraryOpen);
  const setOpen = useStore((s) => s.setLibraryOpen);
  const add = useStore((s) => s.addDevice);
  if (!open) return null;
  const addCenter = (kind: (typeof LIBRARY)[number]) => {
    const st = useStore.getState();
    const { viewport: v, diagram: d } = st;
    const el = document.querySelector('.canvas')!.getBoundingClientRect();
    const g = d.gridSize, step = g * 5;
    const snap = (n: number) => Math.round(n / g) * g;
    // Each click drops the next device under the previous one, like drawing a topology top-down.
    const prev = lastAdded && lastAdded.page === st.pageId ? d.devices.find((x) => x.id === lastAdded!.id) : undefined;
    let x = prev ? prev.x : snap((el.width / 2 - v.x) / v.zoom), y = prev ? prev.y + step : snap((el.height / 2 - v.y) / v.zoom);
    while (d.devices.some((o) => Math.abs(o.x - x) < 60 && Math.abs(o.y - y) < 60)) y += step;
    const id = add(kind, x, y);
    lastAdded = { id, page: st.pageId };
    // Keep the new device in view.
    const sx = x * v.zoom + v.x, sy = y * v.zoom + v.y;
    if (sx < 80 || sy < 60 || sx > el.width - 360 || sy > el.height - 80) canvasApi.reveal(id);
  };
  return (
    <div className="library-band">
      <aside className="library panel" aria-label="Device library">
        <header>
          <span>Devices</span>
          <button className="icon-btn" onClick={() => setOpen(false)} {...tip('Close library', KEYS.escape)}>
            <Icon svg='<path d="M6 6l12 12M18 6 6 18"/>' size={14} stroke={2} />
          </button>
        </header>
        {LIBRARY_GROUPS.map((g) => (
          <section key={g.label} className="lib-group" aria-label={g.label}>
            <div className="lib-head">{g.label}</div>
            <div className="lib-grid">
              {g.kinds.map((k) => (
                <button key={k} data-tour={`lib-${k}`} className="lib-cell" draggable title={`${ICONS[k].label}: drag onto the canvas, or click to add`}
                  onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, k); e.dataTransfer.effectAllowed = 'copy'; }}
                  onClick={() => addCenter(k)}>
                  <Icon svg={ICONS[k].svg} size={28} stroke={2.8} box={56} />
                  <span>{LIBRARY_SHORT[k] ?? ICONS[k].label}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </aside>
    </div>
  );
}
