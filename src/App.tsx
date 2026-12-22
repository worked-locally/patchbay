import { useEffect, useRef, useState } from 'react';
import { Canvas, canvasApi } from './components/Canvas';
import { Icon, inkFromKeys, Library, ShapePicker, Toolbar } from './components/Chrome';
import { Legend, Properties } from './components/Properties';
import { TraceTool } from './components/TraceTool';
import { PageTabs } from './components/Pages';
import { TableDrawer } from './components/Table';
import { canvasColors } from './model/theme';
import { autosave, forgetHandle, openProject, projectOf, restore, saveProject } from './io/file';
import { exportPng, exportSvg } from './io/export';
import { PrintDialog } from './components/Print';
import { emptyDiagram, selItems, useStore } from './store';
import { sampleDiagram } from './sample';
import { flashKey, KEYS, Kbd, matches, tip, type Action } from './ui/shortcuts';
import { HelpPanel, KeyFlash } from './components/Help';
import { Present, startPresenting } from './components/Present';
import { SearchPalette } from './components/Search';
import { BrandMark } from './components/BrandMark';
import { Faceplate } from './components/Faceplate';
import { hasFaceplate } from './model/faceplate';
import { canTunnel } from './model/tunnels';
import { Tooltip } from './ui/Tooltip';
import { connect, setConnectSay } from './ui/connect';
import { tidyUp } from './ui/tidy';
import { applyCursors } from './ui/cursors';
import { lockedSet } from './model/items';
import { Tutorial } from './components/Tutorial';
import { useTour } from './ui/tutorial';

/** Past this many devices on a page, performance mode is offered. */
const PERF_AT = 150;
const CHEVRON = '<path d="m7 10 5 5 5-5"/>';

export default function App() {
  const s = useStore();
  const practising = useTour((t) => t.practising);
  const svgRef = useRef<SVGSVGElement>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [exportBg, setExportBg] = useState(true);
  const C = canvasColors(s.diagram.canvasColors, s.theme, s.diagram.background);

  const say = (t: string) => { setToast(t); window.setTimeout(() => setToast(null), 2600); };
  // A big page asks once per project; either answer is remembered in the file.
  const askPerf = s.diagram.perfMode === undefined && s.diagram.devices.length > PERF_AT && !s.presenting;
  const setPerf = (on: boolean) => s.change((x) => ({ ...x, perfMode: on }), false);

  // Restore the autosaved project, or show the sample on first run.
  useEffect(() => {
    restore().then((p) => { useStore.getState().loadProject(p ?? projectOf(sampleDiagram())); useTour.getState().welcome(); });
  }, []);

  // Autosave a moment after each change.
  useEffect(() => {
    if (s.presenting || practising) return;  // page views are borrowed while presenting, and lessons use a throwaway page
    const id = window.setTimeout(() => { autosave(useStore.getState().project()).catch(() => undefined); }, 400);
    return () => window.clearTimeout(id);
  }, [s.diagram, s.pages, s.pageId, s.viewport, s.presenting, practising]);

  useEffect(() => { localStorage.setItem('patchbay-theme', s.theme); document.documentElement.dataset.theme = s.theme; applyCursors(s.theme); }, [s.theme]);

  const busy = () => { if (!useTour.getState().practising) return false; say('Exit the tutorial first. Your own work is waiting.'); return true; };
  const save = async (as = false) => {
    if (busy()) return;
    try { const n = await saveProject(useStore.getState().project(), as); if (n) { s.markSaved(); say(`Saved ${n}`); } }
    catch (e) { say((e as Error).message); }
  };
  const open = async () => {
    if (busy()) return;
    try { const p = await openProject(() => !useStore.getState().dirty || confirm('Open this file? Changes you have not saved to a file will be lost.')); if (p) { s.loadProject(p); say(`Opened ${p.name}`); } }
    catch (e) { say((e as Error).message); }
  };
  const newProject = () => {
    if (busy()) return;
    if (useStore.getState().dirty && !confirm('Start a new project? Unsaved changes stay only in autosave until you make the next change.')) return;
    forgetHandle();
    s.setDiagram(emptyDiagram());
  };
  const doExport = async (kind: 'svg' | 'png') => {
    const svg = svgRef.current;
    if (!svg) return;
    const name = `${s.diagram.name}-${s.pages.find((p) => p.id === s.pageId)?.name ?? ''}`;
    const ok = kind === 'svg' ? exportSvg(svg, { background: exportBg, name }) : await exportPng(svg, { background: exportBg, name });
    say(ok ? `Exported ${kind.toUpperCase()}` : 'Nothing to export yet');
  };

  useEffect(() => { setConnectSay(say); });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const st = useStore.getState();
      const on = (k: string) => matches(e, k);
      // Presentation mode has its own keys.
      if (st.presenting) return;
      const view = useTour.getState().view;
      if (view === 'welcome' || view === 'list') { if (e.key === 'Escape') useTour.getState().close(); return; }
      if (on(KEYS.present) || (on(KEYS.presentAlt) && !t.closest('input, textarea, select, button, [contenteditable]'))) {
        e.preventDefault(); startPresenting(); return;
      }
      // Search works even from a field; everything else ignores typing.
      if (st.faceplate) {
        // The faceplate is view-only: Esc closes it, saving still works, search and print take over from it.
        if (e.key === 'Escape') { e.preventDefault(); st.setFaceplate(null); return; }
        if (on(KEYS.search) || on(KEYS.print)) st.setFaceplate(null);
        else if (!on(KEYS.save) && !on(KEYS.saveAs)) return;
      }
      if (on(KEYS.print)) { e.preventDefault(); st.setPrintOpen(!st.printOpen); flashKey('print'); return; }
      if (st.printOpen) return;
      if (on(KEYS.search)) { e.preventDefault(); st.setSearchOpen(!st.searchOpen); flashKey('search'); return; }
      // Saving and opening work from inside a field too, so the browser's own dialogs never pop up.
      if (t.closest('input, textarea, select, [contenteditable]')) {
        if (on(KEYS.saveAs)) { e.preventDefault(); save(true); }
        else if (on(KEYS.save)) { e.preventDefault(); save(false); }
        else if (on(KEYS.open)) { e.preventDefault(); open(); }
        return;
      }
      if (e.key === 'Escape' && st.connectPick) { st.setConnectPick(null); say('Connect cancelled.'); return; }
      if (e.key === 'Escape' && (st.helpOpen || st.searchOpen)) { st.setHelpOpen(false); st.setSearchOpen(false); return; }
      const EDITS: Action[] = ['duplicate', 'cut', 'paste', 'group', 'ungroup', 'lock', 'bundle', 'delete', 'connect', 'tidy', 'zone', 'shape', 'note', 'forward', 'backward', 'front', 'back', 'edit', 'tunnel'];
      // Tracing only looks: nothing may change the cable or devices it has picked.
      const LOCKED_WHILE_TRACING: Action[] = ['duplicate', 'cut', 'copy', 'paste', 'group', 'ungroup', 'lock', 'bundle', 'delete', 'connect', 'tidy', 'forward', 'backward', 'front', 'back', 'edit', 'tunnel', 'faceplate', 'selectAll'];
      const run = (action: Action, fn: () => void, label?: string) => {
        e.preventDefault();
        if (st.tool === 'trace' && LOCKED_WHILE_TRACING.includes(action)) return;
        inkFromKeys();
        if (EDITS.includes(action) && st.pageLocked()) { say('This page is locked. Right-click its tab to unlock it.'); return; }
        fn(); flashKey(action, label);
      };
      if (on(KEYS.undo)) run('undo', st.undo);
      else if (on('Ctrl+Shift+Z') || on(KEYS.redo)) run('redo', st.redo);
      else if (on(KEYS.saveAs)) run('saveAs', () => save(true));
      else if (on(KEYS.save)) run('save', () => save(false));
      else if (on(KEYS.open)) run('open', open);
      else if (on(KEYS.duplicate)) run('duplicate', st.duplicateSelection);
      else if (on(KEYS.copy)) {
        // Leave the browser's own copy alone when text is selected on the page.
        if (window.getSelection()?.toString()) return;
        if (st.selection?.type === 'devices') run('copy', () => { const n = st.copySelection(); if (n) say(`Copied ${n} item${n > 1 ? 's' : ''}`); });
      }
      else if (on(KEYS.cut)) { if (st.selection?.type === 'devices') run('cut', () => { st.cutSelection(); }); }
      else if (on(KEYS.paste)) { if (st.canPaste()) run('paste', () => st.paste(canvasApi.pointer() ?? undefined)); }
      else if (on(KEYS.selectAll)) run('selectAll', st.selectAll);
      else if (on(KEYS.ungroup)) run('ungroup', st.ungroup);
      else if (on(KEYS.group)) run('group', st.group);
      else if (on(KEYS.lock)) run('lock', st.toggleLock);
      else if (on(KEYS.front)) run('front', () => st.restack('front'));
      else if (on(KEYS.back)) run('back', () => st.restack('back'));
      else if (on(KEYS.forward)) run('forward', () => st.restack(1));
      else if (on(KEYS.backward)) run('backward', () => st.restack(-1));
      else if (on(KEYS.bundle)) {
        e.preventDefault();
        if (st.tool === 'trace') return;
        if (st.pageLocked()) { say('This page is locked. Right-click its tab to unlock it.'); return; }
        const r = st.selection ? st.bundleSelection() : 'none';
        if (r === 'none') say('Nothing to bundle. Select the end devices, or just their switch.');
        flashKey('bundle', r === 'unbundled' ? 'Unbundle' : r === 'bundled' ? 'Bundle' : undefined);
      }
      else if (on(KEYS.prevPage)) run('prevPage', () => st.stepPage(-1));
      else if (on(KEYS.newProject)) run('newProject', newProject);
      else if (on(KEYS.newPage)) run('newPage', () => st.addPage());
      else if (on(KEYS.nextPage)) run('nextPage', () => st.stepPage(1));
      else if (on(KEYS.fit)) run('fit', () => canvasApi.fit());
      else if (on(KEYS.tidy)) run('tidy', () => { if (!tidyUp()) say('Already tidy.'); });
      else if (e.ctrlKey || e.metaKey || e.altKey) return;
      else if (e.key === '?') run('help', () => st.setHelpOpen(!st.helpOpen));
      else if (e.key === 'Delete' || e.key === 'Backspace') run('delete', st.deleteSelection);
      else if (e.key === 'Escape') { st.select(null); st.setLinkFrom(null); st.setTool('select'); st.setHighlightVlan(null); }
      else if (on(KEYS.select)) run('select', () => st.setTool('select'));
      else if (on(KEYS.pan)) run('pan', () => st.setTool('pan'));
      else if (on(KEYS.device)) run('device', () => st.setTool('device'));
      else if (on(KEYS.link)) {
        // With several devices selected wires them to one device; otherwise it is the link tool.
        const many = st.selection?.type === 'devices' && st.selection.ids.length > 1;
        if (many) run('connect', () => connect());
        else run('link', () => st.setTool('link'));
      }
      else if (on(KEYS.trace)) { if (st.lens === 'logical') run('trace', () => st.setTool('trace')); }
      else if (on(KEYS.zone)) run('zone', () => st.setTool('zone'));
      else if (on(KEYS.shape)) run('shape', () => st.setTool('shape'));
      else if (on(KEYS.note)) run('note', () => st.setTool('note'));
      else if (on(KEYS.tunnel)) {
        const sel = st.selection?.type === 'devices' ? st.selection.ids : [];
        run('tunnel', () => {
          if (st.diagram.devices.filter((x) => sel.includes(x.id) && canTunnel(x)).length < 2) say('Select two or more routers, firewalls or L3 switches first.');
          else st.setTunnelMaker(true);
        });
      }
      else if (e.key === 'Enter' && !t.closest('button') && st.selection?.type === 'devices' && st.selection.ids.length === 1 && !selItems(st.selection).length) {
        const id = st.selection.ids[0];
        if (hasFaceplate(st.diagram.devices.find((x) => x.id === id))) run('faceplate', () => st.setFaceplate(id));
      }
      else if (e.key === 'Enter' && selItems(st.selection).length === 1 && st.selection?.type === 'devices' && !st.selection.ids.length) {
        const it = st.diagram.items?.find((x) => x.id === selItems(st.selection)[0]);
        if (it && !lockedSet(st.diagram).has(it.id)) run('edit', () => { st.checkpoint(); st.setEditing(it.id); });
      }
      else if (on(KEYS.table)) run('table', () => st.setTableOpen(!st.tableOpen));
      else if (on(KEYS.lens)) run('lens', () => st.setLens(st.lens === 'logical' ? 'physical' : 'logical'), st.lens === 'logical' ? 'Physical view' : 'Logical view');
      else if (on(KEYS.zoomReset)) run('zoomReset', () => canvasApi.zoomTo(1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={'app' + (s.presenting ? ' presenting' : '')} style={{ background: C.canvas }}>
      <Canvas svgRef={svgRef} />
      <header className="topbar" style={{ background: C.canvas }}>
        <div className="tb-left">
          <span className="brand"><BrandMark dark={s.theme === 'dark'} />Patchbay</span>
          <span className="tb-name muted" title={s.diagram.name}>{s.diagram.name}{s.dirty && <span className="dirty" aria-label="edited"> •</span>}</span>
          <span className="tb-sep" />
          <Menu label="New">
            <MenuItem label="New project" k={KEYS.newProject} onClick={newProject} />
            <MenuItem label="New page" k={KEYS.newPage} onClick={s.addPage} />
          </Menu>
          <button className="btn ghost" onClick={open} {...tip('Open project', KEYS.open)}>Open</button>
          <Menu label="Save">
            <MenuItem label="Save project" k={KEYS.save} onClick={() => save(false)} />
            <MenuItem label="Save project as…" k={KEYS.saveAs} onClick={() => save(true)} />
            <div className="menu-head">Export · {s.lens}</div>
            <MenuItem label="Print / PDF…" k={KEYS.print} onClick={() => s.setPrintOpen(true)} />
            <MenuItem label="SVG image" onClick={() => doExport('svg')} />
            <MenuItem label="PNG image (2×)" onClick={() => doExport('png')} />
            <label className="check"><input type="checkbox" checked={exportBg} onChange={(e) => setExportBg(e.target.checked)} /> Include background</label>
          </Menu>
          <span className="tb-sep" />
          <button className="icon-btn" disabled={!s.past.length} onClick={s.undo} {...tip('Undo', KEYS.undo)}><Icon svg='<path d="M7 3.500L3.500 7 7 10.500M3.500 7H12a4.750 4.750 0 0 1 0 9.500H9"/>' size={18} box={20} stroke={1.5} /></button>
          <button className="icon-btn" disabled={!s.future.length} onClick={s.redo} {...tip('Redo', KEYS.redo)}><Icon svg='<path d="M13 3.500L16.500 7 13 10.500M16.500 7H8a4.750 4.750 0 0 0 0 9.500h3"/>' size={18} box={20} stroke={1.5} /></button>
        </div>
        <div className="tb-mid">
          <div className="seg" role="group" aria-label="Lens" data-tour="lens">
            <button className={s.lens === 'logical' ? 'on' : ''} onClick={() => s.setLens('logical')} {...tip('Logical view', KEYS.lens)}>Logical</button>
            <button className={s.lens === 'physical' ? 'on' : ''} onClick={() => s.setLens('physical')} {...tip('Physical view', KEYS.lens)}>Physical</button>
          </div>
          <button className="btn ghost present-btn" data-tour="present" onClick={startPresenting} {...tip('Present full screen', KEYS.present)}><Icon svg='<path d="M8 5.5v13l10-6.5z"/>' size={14} stroke={2} />Present</button>
        </div>
        <div className="tb-right">
          <span className="grow" />
          <a className="icon-btn" href="https://github.com/worked-locally/patchbay" target="_blank" rel="noopener noreferrer" {...tip('View on GitHub')}>
            <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0c4.42 0 8 3.58 8 8a8.01 8.01 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27s-1.36.09-2 .27c-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>
          </a>
          <span className="tb-sep" />
          <ZoomBar />
          <span className="tb-sep" />
          <button className={'btn ghost' + (s.helpOpen ? ' on' : '')} aria-pressed={s.helpOpen} onClick={() => s.setHelpOpen(!s.helpOpen)} {...tip('Help', KEYS.help)}>Help</button>
          <button className="icon-btn theme-btn" onClick={() => s.setTheme(s.theme === 'light' ? 'dark' : 'light')} {...tip(s.theme === 'light' ? 'Dark mode' : 'Light mode')}><Icon size={18} box={20} stroke={1.5} svg={s.theme === 'light' ? '<path d="M16.750 11.750A7 7 0 1 1 8.250 3.250a5.750 5.750 0 0 0 8.500 8.500z"/>' : '<circle cx="10" cy="10" r="3.5"/><path d="M10 2.250v1.500M10 16.250v1.500M2.250 10h1.500M16.250 10h1.500M4.500 4.500l1.100 1.100M14.400 14.400l1.100 1.100M4.500 15.500l1.100-1.100M14.400 5.600l1.100-1.100"/>'} /></button>
        </div>
      </header>
      <Toolbar />
      <Library />
      <ShapePicker />
      {s.tool !== 'trace' && <Properties onSay={say} />}
      <TraceTool />
      <Legend />
      <PageTabs />
      <TableDrawer />
      {(s.tool === 'zone' || s.tool === 'shape' || s.tool === 'note') && <div className="hint panel">{s.tool === 'note' ? 'Click where the note goes, then type.' : `Drag to draw a ${s.tool === 'zone' ? 'zone' : s.shapeKind === 'rect' ? 'rectangle' : s.shapeKind}, or click for the default size.`} Esc to cancel.</div>}
      {s.tool === 'link' && <div className="hint panel">{s.linkFrom ? 'Now click the other end.' : 'Click a device, note or shape to start.'} Esc to cancel.</div>}
      {toast && <div className="toast panel" role="status">{toast}</div>}
      {askPerf && !toast && (
        <div className="toast panel ask" role="status">
          <span>Big page ({s.diagram.devices.length} devices). Turn on performance mode?</span>
          <button className="btn solid" onClick={() => setPerf(true)}>Turn on</button>
          <button className="btn ghost" onClick={() => setPerf(false)}>Not now</button>
        </div>
      )}
      <HelpPanel />
      <Faceplate />
      <PrintDialog svgRef={svgRef} />
      <SearchPalette />
      <KeyFlash />
      <Tooltip />
      <Tutorial />
      {s.presenting && <Present />}
    </div>
  );
}

/** A top-bar menu that opens on hover or click. */
function Menu({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const timer = useRef(0);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={wrap} className="menu-wrap"
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') { window.clearTimeout(timer.current); setOpen(true); } }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') timer.current = window.setTimeout(() => setOpen(false), 220); }}>
      <button className="btn ghost menu-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}<Icon svg={CHEVRON} size={14} stroke={2} />
      </button>
      {open && (
        <div className="menu panel" role="menu" onClick={(e) => { if ((e.target as HTMLElement).closest('button')) setOpen(false); }}>
          {children}
        </div>
      )}
    </div>
  );
}

function MenuItem({ label, k, onClick }: { label: string; k?: string; onClick: () => void }) {
  return <button role="menuitem" onClick={onClick}><span>{label}</span>{k && <Kbd k={k} />}</button>;
}

function ZoomBar() {
  const zoom = useStore((s) => s.viewport.zoom);
  return (
    <div className="zoombar" role="group" aria-label="Zoom">
      <button className="icon-btn" onClick={() => canvasApi.zoomBy(1 / 1.25)} {...tip('Zoom out', 'Ctrl+Scroll')}><Icon svg='<path d="M6 12h12"/>' size={16} /></button>
      <button className="zoom-pct" onClick={() => canvasApi.zoomTo(1)} {...tip('Reset to 100%', KEYS.zoomReset)}>{Math.round(zoom * 100)}%</button>
      <button className="icon-btn" onClick={() => canvasApi.zoomBy(1.25)} {...tip('Zoom in', 'Ctrl+Scroll')}><Icon svg='<path d="M6 12h12M12 6v12"/>' size={16} /></button>
      <button className="icon-btn" onClick={() => canvasApi.fit()} {...tip('Fit to screen', KEYS.fit)}><Icon svg='<path d="M2.750 6.500v-2a1.750 1.750 0 0 1 1.750-1.750h2M13.500 2.750h2a1.750 1.750 0 0 1 1.750 1.750v2M17.250 13.500v2a1.750 1.750 0 0 1-1.750 1.750h-2M6.500 17.250h-2a1.750 1.750 0 0 1-1.750-1.750v-2"/><rect x="6.5" y="6.5" width="7" height="7" rx="1.75" fill="currentColor" stroke="none"/>' size={18} box={20} stroke={1.5} /></button>
    </div>
  );
}
