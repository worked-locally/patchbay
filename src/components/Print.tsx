import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { printClone, regionUrl } from '../io/export';
import {
  bestOrient, biggerSheet, dims, drawingBounds, fitScale, inches, MARGIN, PAPERS, printArea, READABLE, reshape, tiles,
  type Orient, type PaperSize, type Rect,
} from '../model/paper';
import { KEYS, Kbd } from '../ui/shortcuts';
import { labelBoxes } from '../geometry/layout';

type Mode = 'fit' | 'split';
interface Sheet { url: string; area: Rect }

/** Two frames: long enough for React to repaint the canvas after a theme switch. */
const frames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/**
 * Print / PDF preview. A Paper page prints its sheet as laid out; a Canvas page fits the drawing to one sheet
 * or splits it across several. Prints in light mode by default and never with background effects.
 */
export function PrintDialog({ svgRef }: { svgRef: React.RefObject<SVGSVGElement | null> }) {
  const open = useStore((s) => s.printOpen);
  if (!open) return null;
  return <PrintBody svgRef={svgRef} />;
}

function PrintBody({ svgRef }: { svgRef: React.RefObject<SVGSVGElement | null> }) {
  const s = useStore();
  const d = s.diagram;
  const paper = d.paper?.on ? d.paper : null;
  const pageName = s.pages.find((p) => p.id === s.pageId)?.name ?? '';
  const bounds = useMemo(() => drawingBounds(d, labelBoxes(d, s.lens)), [d, s.lens]);
  const [size, setSize] = useState<PaperSize>(paper?.size ?? 'letter');
  const [orient, setOrient] = useState<Orient | 'auto'>(paper ? paper.orient : 'auto');
  const [mode, setMode] = useState<Mode>('fit');
  const [splitPct, setSplitPct] = useState(100);
  const [light, setLight] = useState(true);
  const [clone, setClone] = useState<SVGSVGElement | null>(null);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [busy, setBusy] = useState(false);
  const urls = useRef<string[]>([]);

  const close = () => s.setPrintOpen(false);

  // Capture the drawing once per theme choice: switch to light for a moment if asked, then put it back.
  useEffect(() => {
    let live = true;
    (async () => {
      const svg = svgRef.current;
      if (!svg) return;
      const flip = light && useStore.getState().theme === 'dark';
      if (flip) { useStore.getState().setCanvasTheme('light'); await frames(); }
      const c = printClone(svg);
      if (flip) useStore.getState().setCanvasTheme(null);
      if (live) setClone(c);
    })();
    return () => { live = false; };
  }, [light, svgRef]);

  const o: Orient = orient === 'auto' ? (paper ? paper.orient : bounds ? bestOrient(bounds, size) : 'landscape') : orient;
  const fitPct = paper ? paper.scale : bounds ? fitScale(bounds, size, o) : 1;
  const scale = mode === 'split' ? splitPct / 100 : fitPct;
  const areas: Rect[] = useMemo(() => {
    if (!bounds && !paper) return [];
    if (mode === 'fit') return paper ? [printArea({ ...paper, size, orient: o })] : [centerArea(bounds!, size, o, fitPct)];
    return tiles(bounds ?? printArea(paper!), size, o, scale);
  }, [bounds, paper, mode, size, o, fitPct, scale]);

  useEffect(() => {
    if (!clone) return;
    const next = areas.map((area) => ({ url: regionUrl(clone, area), area }));
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = next.map((x) => x.url);
    setSheets(next);
  }, [clone, areas]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  });

  const small = mode === 'fit' && fitPct < READABLE;
  const bigger = small && bounds ? biggerSheet(bounds, size) : null;
  const splitCount = bounds ? tiles(bounds, size, o, 1).length : 1;
  const ii = inches(size, o);

  const doPrint = async () => {
    if (!sheets.length) return;
    setBusy(true);
    const root = document.createElement('div');
    root.id = 'print-root';
    const style = document.createElement('style');
    style.textContent = `@page { size: ${ii.w}in ${ii.h}in; margin: 0; }`;
    const title = [d.name, pageName].filter(Boolean).join(' · ');
    sheets.forEach((sh, i) => {
      const page = document.createElement('div');
      page.className = 'print-sheet';
      page.style.width = `${ii.w}in`;
      page.style.height = `${ii.h}in`;
      const img = document.createElement('img');
      img.src = sh.url;
      img.alt = '';
      Object.assign(img.style, { left: `${MARGIN}in`, top: `${MARGIN}in`, width: `${ii.w - 2 * MARGIN}in`, height: `${ii.h - 2 * MARGIN}in` });
      page.appendChild(img);
      const foot = document.createElement('div');
      foot.className = 'print-foot';
      foot.textContent = `${title}${sheets.length > 1 ? `  ·  sheet ${i + 1} of ${sheets.length}` : ''}  ·  ${Math.round(scale * 100)}%`;
      page.appendChild(foot);
      root.appendChild(page);
    });
    document.head.appendChild(style);
    document.body.appendChild(root);
    document.body.classList.add('printing');
    await Promise.all([...root.querySelectorAll('img')].map((im) => im.decode().catch(() => undefined)));
    const prevTitle = document.title;
    document.title = (title || 'Patchbay').replace(/[\\/:*?"<>|]+/g, '-');
    window.print();
    document.title = prevTitle;
    document.body.classList.remove('printing');
    root.remove();
    style.remove();
    setBusy(false);
  };

  const sizes = Object.keys(PAPERS) as PaperSize[];
  const setPageSize = (z: PaperSize) => { setSize(z); if (paper) s.setPaper(reshape(paper, z, o)); };

  return (
    <div className="print-screen" role="dialog" aria-label="Print or save as PDF">
      <div className="print-preview">
        {!bounds && !paper ? <p className="muted">Nothing to print on this page yet.</p> : (
          <div className={'print-grid' + (sheets.length > 1 ? ' many' : '')} style={{ gridTemplateColumns: `repeat(${cols(areas)}, auto)` }}>
            {sheets.map((sh, i) => (
              <div key={i} className="print-thumb" style={{ aspectRatio: `${ii.w} / ${ii.h}`, ['--m' as string]: `${(MARGIN / ii.w) * 100}%`, ['--mv' as string]: `${(MARGIN / ii.h) * 100}%` }}>
                <img src={sh.url} alt={`Sheet ${i + 1}`} />
                {sheets.length > 1 && <span className="print-num">{i + 1}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
      <aside className="print-side panel">
        <div className="print-title">Print / PDF</div>
        <p className="muted small">{paper ? `Prints this page's sheet as laid out.` : 'This page is an endless canvas: fit it to a sheet, or split it across several.'}</p>
        <label className="field"><span className="field-label">Paper</span>
          <select value={size} onChange={(e) => setPageSize(e.target.value as PaperSize)}>
            {sizes.map((k) => <option key={k} value={k}>{PAPERS[k].label} · {dims(k, 'portrait')}</option>)}
          </select>
        </label>
        <div className="field"><span className="field-label">Orientation</span>
          <div className="seg" role="group" aria-label="Orientation">
            {!paper && <button className={orient === 'auto' ? 'on' : ''} onClick={() => setOrient('auto')}>Auto</button>}
            {(['portrait', 'landscape'] as Orient[]).map((x) => (
              <button key={x} className={orient === x ? 'on' : ''} onClick={() => { setOrient(x); if (paper) s.setPaper(reshape(paper, size, x)); }}>{x === 'portrait' ? 'Portrait' : 'Landscape'}</button>
            ))}
          </div>
        </div>
        <div className="field"><span className="field-label">Layout</span>
          <div className="seg" role="group" aria-label="Layout">
            <button className={mode === 'fit' ? 'on' : ''} onClick={() => setMode('fit')}>{paper ? 'As laid out' : 'Fit to one sheet'}</button>
            <button className={mode === 'split' ? 'on' : ''} onClick={() => setMode('split')}>Split across sheets</button>
          </div>
        </div>
        {mode === 'split' && (
          <label className="field"><span className="field-label">Scale · {sheets.length} sheet{sheets.length === 1 ? '' : 's'}</span>
            <input type="range" min={40} max={150} step={5} value={splitPct} onChange={(e) => setSplitPct(Number(e.target.value))} />
            <span className="muted small">{splitPct}%. {splitPct >= 100 ? 'True size or bigger.' : 'Smaller, so fewer sheets.'} Each sheet is numbered in its footer.</span>
          </label>
        )}
        <div className={'print-stat' + (small ? ' warn' : '')}>
          <b>{Math.round(scale * 100)}%</b> · {sheets.length} sheet{sheets.length === 1 ? '' : 's'} · {PAPERS[size].label} {o === 'portrait' ? 'portrait' : 'landscape'}
        </div>
        {small && (
          <div className="print-warn">
            <p>At {Math.round(fitPct * 100)}% the names print small.</p>
            <div className="print-warn-actions">
              {bigger && <button className="btn ghost" onClick={() => setPageSize(bigger)}>Use {PAPERS[bigger].label}</button>}
              <button className="btn ghost" onClick={() => { setMode('split'); setSplitPct(100); }}>Split across {splitCount} sheet{splitCount === 1 ? '' : 's'}</button>
            </div>
          </div>
        )}
        <label className="switch">
          <input type="checkbox" checked={light} onChange={(e) => setLight(e.target.checked)} />
          <span className="switch-track" aria-hidden="true" /> Print in light mode
        </label>
        <p className="muted small">Ink-friendly and easy to read on paper. Background patterns and effects never print. For a PDF, pick "Save as PDF" as the printer.</p>
        <span className="grow" />
        <div className="print-actions">
          <button className="btn ghost" onClick={close}>Cancel <Kbd k="Esc" /></button>
          <button className="btn solid" disabled={busy || !sheets.length} onClick={doPrint}>Print… <Kbd k={KEYS.print} /></button>
        </div>
      </aside>
    </div>
  );
}

/** The print area of a sheet centered on a rectangle at a scale. */
function centerArea(r: Rect, size: PaperSize, o: Orient, scale: number): Rect {
  const i = inches(size, o);
  const w = ((i.w - 2 * MARGIN) * 96) / scale, h = ((i.h - 2 * MARGIN) * 96) / scale;
  return { x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, w, h };
}

/** Columns in a tiled layout: tiles in one row share a y. */
function cols(areas: Rect[]): number {
  if (!areas.length) return 1;
  return areas.filter((a) => Math.abs(a.y - areas[0].y) < 0.5).length;
}
