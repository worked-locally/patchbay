import { useEffect, useRef, useState } from 'react';
import { canvasApi } from './Canvas';
import { Icon } from './Chrome';
import { useStore } from '../store';
import { drawingBounds, sheetRect, type Rect } from '../model/paper';
import { labelBoxes } from '../geometry/layout';
import { effectiveBundles } from '../geometry/bundles';
import { box } from '../model/items';
import { tracePath, type Trace } from '../model/path';
import { flashKey, KEYS, matches, tip } from '../ui/shortcuts';

type PTool = 'hand' | 'laser' | 'mark' | 'trace';
type Laser = 'red' | 'green';
/** Laser colors stay vivid on purpose: a pointer has to be seen from the back of the room. */
const LASER: Record<Laser, string> = { red: '255,45,85', green: '20,214,92' };
const LASER_KEY = 'patchbay-laser';
type Sample = { x: number; y: number; t: number };

/** The dot is a real cursor, so it moves with the mouse instead of a drawn frame behind it. */
const laserCursor = (rgb: string) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><radialGradient id="g"><stop offset="0" stop-color="rgb(${rgb})"/><stop offset=".45" stop-color="rgb(${rgb})" stop-opacity=".75"/><stop offset="1" stop-color="rgb(${rgb})" stop-opacity="0"/></radialGradient><circle cx="12" cy="12" r="10" fill="url(#g)"/><circle cx="12" cy="12" r="2" fill="#fff"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, crosshair`;
};

/** Irons hand jitter out of the samples; the two ends stay put. */
export function calm(p: Sample[]): Sample[] {
  for (let n = 0; n < 3; n++) {
    p = p.map((s, i) => (i && i < p.length - 1 ? { x: (p[i - 1].x + 2 * s.x + p[i + 1].x) / 4, y: (p[i - 1].y + 2 * s.y + p[i + 1].y) / 4, t: s.t } : s));
  }
  return p;
}

/** A curve through the mouse samples (Catmull-Rom), cut into pieces short enough to look round. */
export function smooth(p: Sample[]): Sample[] {
  const out = [p[0]];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], d = p[i + 2] ?? c;
    const n = Math.max(1, Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) / 3));
    for (let k = 1; k <= n; k++) {
      const u = k / n;
      const at = (w: number, x: number, y: number, z: number) =>
        0.5 * (2 * x + (y - w) * u + (2 * w - 5 * x + 4 * y - z) * u * u + (3 * x - w - 3 * y + z) * u * u * u);
      out.push({ x: at(a.x, b.x, c.x, d.x), y: at(a.y, b.y, c.y, d.y), t: b.t + (c.t - b.t) * u });
    }
  }
  return out;
}

/** The tail's outline: as wide as the dot's core at the head, a point where it dies. */
function ribbon(g: CanvasRenderingContext2D, p: Sample[], now: number) {
  const radius = (s: Sample) => 2 * Math.max(0, 1 - (now - s.t) / TRAIL);
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], len = Math.hypot(b.x - a.x, b.y - a.y);
    if (!len) continue;
    const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len, ra = radius(a), rb = radius(b);
    // Both shapes wind the same way, so where they overlap stays one even color.
    g.moveTo(a.x + nx * ra, a.y + ny * ra);
    g.lineTo(b.x + nx * rb, b.y + ny * rb);
    g.lineTo(b.x - nx * rb, b.y - ny * rb);
    g.lineTo(a.x - nx * ra, a.y - ny * ra);
    g.closePath();
    g.moveTo(b.x + rb, b.y);
    g.arc(b.x, b.y, rb, 0, Math.PI * 2, true);
  }
}

/** The toolbar shows while the pointer is this close to the left edge (px). */
const EDGE = 96;
type Pt = { x: number; y: number };
interface Stroke { pts: Pt[]; width: number; up: number | null }

/** Laser tail, then how long a highlight holds and fades (ms). */
const TRAIL = 180, HOLD = 4000, FADE = 2000;

type KeyboardLock = { lock?: (keys: string[]) => Promise<void>; unlock?: () => void };
const keyboard = () => (navigator as unknown as { keyboard?: KeyboardLock }).keyboard;

/** Start presenting. Must run inside a click or key press, or the browser refuses full screen. */
export function startPresenting() {
  const s = useStore.getState();
  if (s.presenting) return;
  (document.activeElement as HTMLElement | null)?.blur?.();
  s.setHelpOpen(false); s.setSearchOpen(false); s.setPrintOpen(false); s.setFaceplate(null); s.setTunnelMaker(false);
  s.setEditing(null); s.setConnectPick(null); s.setLinkFrom(null); s.setTool('select');
  useStore.setState({ presenting: true });
  // With Esc locked (Chrome, Edge) a tap reaches us and holding it leaves full screen.
  document.documentElement.requestFullscreen?.().then(() => keyboard()?.lock?.(['Escape'])).catch(() => undefined);
}

export function stopPresenting() {
  useStore.setState({ presenting: false });
  keyboard()?.unlock?.();
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
}

/** What a presentation page is framed on: its sheet of paper, or else the drawing. */
function frameOf(): Rect | null {
  const { diagram: d, lens } = useStore.getState();
  if (d.paper?.on) return sheetRect(d.paper);
  return drawingBounds(d, labelBoxes(d, lens));
}

const attr = (name: string, id: string) => `[${name}="${id.replace(/["\\]/g, '\\$&')}"]`;

/** CSS that dims the page except what is lit. Looms stand in for the cables and devices folded into them. */
function spotlightCss(devs: string[], links: string[], glow: string[], glowLinks: boolean): string {
  const d = useStore.getState().diagram;
  const root = '.app.presenting [data-world]';
  const lit = [...devs.map((id) => attr('data-dev', id)), ...links.map((id) => attr('data-link', id))];
  const looms = effectiveBundles(d).filter((b) => b.links.some((l) => links.includes(l))).map((b) => attr('data-loom', b.id));
  const on = [...lit, ...looms];
  const css = [
    `${root} > :is([data-dev],[data-link],[data-loom],[data-tag],[data-conn]) { opacity: .14 !important; }`,
    `${root} > [data-item] { opacity: .45; }`,
  ];
  if (on.length) css.push(`${on.map((s) => `${root} > ${s}`).join(',')} { opacity: 1 !important; }`);
  if (links.length) css.push(`${links.map((id) => `${root} > ${attr('data-tag', id)}`).join(',')} { opacity: 1 !important; }`);
  if (glow.length) css.push(`${glow.map((id) => `${root} > g[transform]${attr('data-dev', id)}`).join(',')} { filter: drop-shadow(0 0 7px var(--accent)) drop-shadow(0 0 3px var(--accent)); }`);
  if (glowLinks && on.length) {
    const hit = [...links.map((id) => attr('data-link', id)), ...looms];
    if (hit.length) css.push(`${hit.map((s) => `${root} > ${s} > path:last-of-type`).join(',')} { stroke: var(--accent); stroke-opacity: .34; }`);
  }
  return css.join('\n');
}

export function Present() {
  const [tool, setTool] = useState<PTool>('hand');
  const [laser, setLaser] = useState<Laser>(() => (localStorage.getItem(LASER_KEY) === 'green' ? 'green' : 'red'));
  const [bar, setBar] = useState(true);
  const [spot, setSpot] = useState<{ type: 'dev' | 'link'; id: string } | null>(null);
  const [ends, setEnds] = useState<string[]>([]);
  const pageId = useStore((s) => s.pageId);
  const pages = useStore((s) => s.pages);
  const lens = useStore((s) => s.lens);
  const d = useStore((s) => s.diagram);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const trail = useRef<{ x: number; y: number; t: number }[]>([]);
  const dot = useRef<Pt | null>(null);
  const strokes = useRef<Stroke[]>([]);
  const raf = useRef(0);
  const press = useRef<{ x: number; y: number; lastX: number; lastY: number; pan: boolean; moved: boolean; stroke: Stroke | null } | null>(null);
  /** The view is still the page's own framing (nobody zoomed, panned or flew into a zone). */
  const framed = useRef(true);
  const flights = useRef(0);
  const barTimer = useRef(0);
  const overBar = useRef(false);
  /** A drag is moving the view: the hand closes. */
  const [grabbing, setGrabbing] = useState(false);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const laserRef = useRef(laser);
  laserRef.current = laser;

  const fit = (ms = 320) => {
    const r = frameOf();
    framed.current = true;
    flights.current = 0;
    if (r) canvasApi.flyTo(r, { pad: 36, ms });
  };

  const draw = () => {
    raf.current = 0;
    const c = canvas.current, g = c?.getContext('2d');
    if (!c || !g) return;
    const dpr = window.devicePixelRatio || 1, W = window.innerWidth, H = window.innerHeight;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const now = performance.now(), v = canvasApi.view();
    g.lineCap = 'round'; g.lineJoin = 'round';

    // Highlights live in drawing coordinates, so they stay on their spot through zoom and pan.
    strokes.current = strokes.current.filter((s) => s.up === null || now - s.up < HOLD + FADE);
    for (const s of strokes.current) {
      const age = s.up === null ? 0 : now - s.up;
      g.globalAlpha = 0.45 * (age <= HOLD ? 1 : 1 - (age - HOLD) / FADE);
      g.strokeStyle = '#FACC15';
      g.lineWidth = s.width * v.zoom;
      const p = s.pts.map((q) => ({ x: v.left + v.x + q.x * v.zoom, y: v.top + v.y + q.y * v.zoom }));
      g.beginPath();
      g.moveTo(p[0].x, p[0].y);
      for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i].x, p[i].y, (p[i].x + p[i + 1].x) / 2, (p[i].y + p[i + 1].y) / 2);
      g.lineTo(p[p.length - 1].x + 0.01, p[p.length - 1].y);
      g.stroke();
    }

    trail.current = trail.current.filter((p) => now - p.t < TRAIL);
    const t = trail.current;
    const rgb = LASER[laserRef.current];
    if (t.length > 1) {
      // One filled shape, so the see-through tail has no joints where pieces would stack up.
      g.beginPath();
      const p = smooth(calm(t)), a = p[0], b = p[p.length - 1];
      ribbon(g, p, now);
      // Fades out toward the tail.
      const fade = g.createLinearGradient(a.x, a.y, b.x + 0.01, b.y);
      fade.addColorStop(0, `rgba(${rgb},0)`); fade.addColorStop(1, `rgba(${rgb},.65)`);
      g.fillStyle = fade;
      g.fill();
    }
    if (dot.current && toolRef.current === 'laser') {
      const { x, y } = dot.current;
      g.globalAlpha = 1;
      const glow = g.createRadialGradient(x, y, 0, x, y, 10);
      glow.addColorStop(0, `rgb(${rgb})`); glow.addColorStop(0.45, `rgba(${rgb},.75)`); glow.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = glow; g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    // Only keep drawing while something is changing or could move under a highlight.
    if (t.length || strokes.current.length) kick();
  };
  const kick = () => { if (!raf.current) raf.current = requestAnimationFrame(draw); };

  /** Show the toolbar; it leaves after `ms` unless the pointer is on it or still near the left edge. */
  const wake = (ms: number) => {
    setBar(true);
    window.clearTimeout(barTimer.current);
    barTimer.current = window.setTimeout(() => { if (!overBar.current) setBar(false); }, ms);
  };
  const near = useRef(false);
  /** Near the left edge the toolbar comes in and stays; moving away lets it go. Anywhere else it is left alone. */
  const edge = (x: number, touch: boolean) => {
    const was = near.current;
    near.current = x < EDGE;
    if (near.current && touch) wake(2500);
    else if (near.current) { window.clearTimeout(barTimer.current); setBar(true); }
    else if (was) wake(350);
  };

  // Remember where the person was, and put it all back on the way out.
  useEffect(() => {
    const s = useStore.getState();
    const before = { pageId: s.pageId, viewport: { ...s.viewport }, lens: s.lens, selection: s.selection, expanded: s.expanded, highlightVlan: s.highlightVlan, views: new Map(s.pages.map((p) => [p.id, p.view])) };
    useStore.setState({ selection: null, highlightVlan: null, expanded: [] });
    wake(2500);
    return () => {
      canvasApi.stop();
      cancelAnimationFrame(raf.current); raf.current = 0;
      window.clearTimeout(barTimer.current);
      useStore.getState().switchPage(before.pageId);
      useStore.setState((x) => ({
        viewport: { ...before.viewport }, lens: before.lens, selection: before.selection, expanded: before.expanded, highlightVlan: before.highlightVlan,
        pages: x.pages.map((p) => ({ ...p, view: before.views.get(p.id) })),
      }));
    };
  }, []);

  // Each page opens framed, with nothing left over from the last one.
  useEffect(() => {
    strokes.current = [];
    setSpot(null); setEnds([]);
    useStore.setState({ selection: null });
    let b = 0;
    const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => fit(0)); });
    kick();
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); };
  }, [pageId]);

  useEffect(() => {
    const resize = () => { if (framed.current) fit(0); kick(); };
    // Leaving full screen by the browser's own means ends the talk too.
    let was = !!document.fullscreenElement;
    const full = () => { if (was && !document.fullscreenElement) stopPresenting(); was = !!document.fullscreenElement; };
    window.addEventListener('resize', resize);
    document.addEventListener('fullscreenchange', full);
    return () => { window.removeEventListener('resize', resize); document.removeEventListener('fullscreenchange', full); };
  }, []);

  useEffect(() => {
    const el = layer.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      framed.current = false;
      canvasApi.zoomAtPoint(Math.exp(-e.deltaY * unit * 0.0016), e.clientX, e.clientY);
      // The zoom eases over a few frames; keep highlights glued to the drawing while it does.
      kick();
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const clear = () => { setSpot(null); setEnds([]); useStore.setState({ selection: null }); };
  const pickTool = (t: PTool) => { setTool(t); if (t === 'trace') clear(); else setEnds([]); trail.current = []; kick(); };
  const paint = (c: Laser) => { setLaser(c); localStorage.setItem(LASER_KEY, c); pickTool('laser'); };
  const step = (dir: 1 | -1) => useStore.getState().stepPage(dir);
  const flipLens = () => { const s = useStore.getState(); s.setLens(s.lens === 'logical' ? 'physical' : 'logical'); };

  /** Esc backs out one thing at a time: the spotlight, then the zoom, then the show. */
  const back = useRef(() => {});
  back.current = () => {
    if (spot || ends.length) { clear(); return; }
    if (!framed.current) {
      if (flights.current > 1) { flights.current--; canvasApi.flyBack(); } else fit();
      kick();
      return;
    }
    stopPresenting();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl+R and F12 stay with the browser; everything else is ours while presenting.
      if (matches(e, KEYS.present) || matches(e, KEYS.save) || matches(e, KEYS.print) || matches(e, KEYS.open)) { e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === 'Escape') back.current();
      else if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ') step(1);
      else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') step(-1);
      else if (k === KEYS.lens.toLowerCase()) { flipLens(); flashKey('lens', useStore.getState().lens === 'logical' ? 'Logical view' : 'Physical view'); }
      else if (k === KEYS.pan.toLowerCase()) pickTool('hand');
      else if (k === 'l') { if (toolRef.current === 'laser') paint(laserRef.current === 'red' ? 'green' : 'red'); else pickTool('laser'); }
      else if (k === 'h') pickTool('mark');
      else if (k === 't') pickTool('trace');
      else if (k === '0') fit();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** The drawing under a screen point (the presentation layer itself sits on top of it). */
  const under = (x: number, y: number) => {
    for (const el of document.elementsFromPoint(x, y)) {
      const hit = el.closest?.('[data-world] [data-dev], [data-world] [data-link], [data-world] [data-loom]');
      if (hit) return { dev: hit.getAttribute('data-dev'), link: hit.getAttribute('data-link'), loom: hit.getAttribute('data-loom') };
    }
    return null;
  };

  const click = (x: number, y: number) => {
    const hit = under(x, y);
    if (tool === 'trace') {
      if (!hit?.dev) { clear(); return; }
      setEnds((prev) => (prev.length === 1 ? (prev[0] === hit.dev ? [] : [prev[0], hit.dev!]) : [hit.dev!]));
      return;
    }
    if (hit?.dev) { useStore.setState({ selection: null }); setSpot({ type: 'dev', id: hit.dev }); }
    else if (hit?.link) { useStore.setState({ selection: { type: 'link', id: hit.link } }); setSpot({ type: 'link', id: hit.link }); }
    else if (hit?.loom) useStore.getState().toggleExpanded(hit.loom, !useStore.getState().expanded.includes(hit.loom));
    else clear();
  };

  /** Double-click inside a zone flies into the smallest one under the pointer. */
  const dive = (e: React.MouseEvent) => {
    if ((tool !== 'hand' && tool !== 'laser') || under(e.clientX, e.clientY)) return;
    const v = canvasApi.view();
    const p = { x: (e.clientX - v.left - v.x) / v.zoom, y: (e.clientY - v.top - v.y) / v.zoom };
    const zone = canvasApi.items().filter((i) => i.type === 'zone' && !i.collapsed)
      .map(box).filter((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h)
      .sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (!zone) return;
    framed.current = false;
    flights.current++;
    canvasApi.flyTo(zone, { pad: 48, ms: 420, remember: true });
    kick();
  };

  const down = (e: React.PointerEvent) => {
    if (e.button > 2) return;
    if (e.pointerType === 'touch') edge(e.clientX, true);
    layer.current!.setPointerCapture?.(e.pointerId);
    const pan = e.button !== 0;
    let stroke: Stroke | null = null;
    if (!pan && tool === 'mark') {
      const v = canvasApi.view();
      stroke = { pts: [{ x: (e.clientX - v.left - v.x) / v.zoom, y: (e.clientY - v.top - v.y) / v.zoom }], width: 18 / v.zoom, up: null };
      strokes.current.push(stroke);
      kick();
    }
    press.current = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, pan, moved: false, stroke };
  };
  const move = (e: React.PointerEvent) => {
    if (!press.current) edge(e.clientX, e.pointerType === 'touch');
    // A finger has no cursor, so only touch gets a drawn dot.
    dot.current = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null;
    if (tool === 'laser') {
      // A fast mouse reports more often than the browser delivers events; take every sample.
      const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const s of all.length ? all : [e.nativeEvent]) trail.current.push({ x: s.clientX, y: s.clientY, t: s.timeStamp });
    }
    const p = press.current;
    if (p) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 5) p.moved = true;
      if (p.stroke) {
        const v = canvasApi.view();
        p.stroke.pts.push({ x: (e.clientX - v.left - v.x) / v.zoom, y: (e.clientY - v.top - v.y) / v.zoom });
      } else if (p.moved) {
        setGrabbing(true);
        framed.current = false;
        canvasApi.panBy(e.clientX - p.lastX, e.clientY - p.lastY);
      }
      p.lastX = e.clientX; p.lastY = e.clientY;
    }
    kick();
  };
  const up = (e: React.PointerEvent) => {
    const p = press.current;
    press.current = null;
    setGrabbing(false);
    if (!p) return;
    if (p.stroke) p.stroke.up = performance.now();
    else if (!p.moved && !p.pan) click(e.clientX, e.clientY);
    kick();
  };

  const name = (id: string) => d.devices.find((x) => x.id === id)?.hostname || 'device';
  const trace: Trace | null = ends.length === 2 ? tracePath(d, ends[0], ends[1]) : null;
  let css = '';
  if (ends.length) css = trace ? spotlightCss(trace.devices, trace.links, ends, true) : spotlightCss(ends, [], ends, false);
  else if (spot?.type === 'link') {
    const l = d.links.find((x) => x.id === spot.id);
    if (l) css = spotlightCss([l.a, l.b], [l.id], [], false);
  } else if (spot) {
    const own = d.links.filter((l) => l.a === spot.id || l.b === spot.id);
    css = spotlightCss([spot.id, ...own.flatMap((l) => [l.a, l.b])], own.map((l) => l.id), [spot.id], false);
  }
  const status = tool !== 'trace' ? '' : !ends.length ? 'Trace: click the first device' : ends.length === 1 ? `From ${name(ends[0])}: click the second device`
    : trace ? `${name(ends[0])} → ${name(ends[1])} · ${trace.hops} hop${trace.hops === 1 ? '' : 's'} · shortest cabled path` : `No cabled path from ${name(ends[0])} to ${name(ends[1])}`;
  const at = pages.findIndex((p) => p.id === pageId);
  const toolBtn = (t: PTool, label: string, key: string, svg: string) => (
    <button className={'tool' + (tool === t ? ' on' : '')} aria-pressed={tool === t} onClick={(e) => { e.currentTarget.blur(); pickTool(t); }} {...tip(label, key, 'right')}>
      <Icon svg={svg} size={20} />
    </button>
  );

  return (
    <>
      {css && <style>{css}</style>}
      <div ref={layer} className={'present-layer tool-' + tool + (grabbing ? ' grabbing' : '')} style={tool === 'laser' ? { cursor: laserCursor(LASER[laser]) } : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onPointerLeave={() => { dot.current = null; if (near.current) { near.current = false; wake(350); } kick(); }} onDoubleClick={dive} onContextMenu={(e) => e.preventDefault()} />
      <canvas ref={canvas} className="present-ink" aria-hidden="true" />
      {status && <div className="present-status panel" role="status">{status}</div>}
      <div className={'present-rail panel' + (bar ? '' : ' away')} role="toolbar" aria-label="Presentation"
        onPointerEnter={() => { overBar.current = true; dot.current = null; window.clearTimeout(barTimer.current); setBar(true); kick(); }}
        onPointerLeave={() => { overBar.current = false; wake(350); }} onFocus={() => wake(2500)}>
        {toolBtn('hand', 'Pointer', KEYS.pan, '<path d="M9 13V4.500a1.500 1.500 0 0 1 3 0V11M12 10.500a1.500 1.500 0 0 1 3 0V11.500M15 11a1.500 1.500 0 0 1 3 0V12M18 11.800a1.500 1.500 0 0 1 3 0V15a6 6 0 0 1-6 6h-2a6 6 0 0 1-4.800-2.400L5 14.800a1.500 1.500 0 0 1 2.300-1.900L9 14.500"/>')}
        {toolBtn('laser', 'Laser', 'L', '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>')}
        {tool === 'laser' && <span className="laser-colors" role="group" aria-label="Laser color">
          {(['red', 'green'] as Laser[]).map((c) => (
            <button key={c} className={laser === c ? 'on' : ''} aria-pressed={laser === c} style={{ '--laser': `rgb(${LASER[c]})` } as React.CSSProperties}
              onClick={(e) => { e.currentTarget.blur(); paint(c); }} {...tip(c === 'red' ? 'Red laser' : 'Green laser', laser === c ? undefined : 'L', 'right')} />
          ))}
        </span>}
        {toolBtn('mark', 'Highlight', 'H', '<path d="m14 5 5 5-8 8H6v-5z"/><path d="M4 21h16"/>')}
        {toolBtn('trace', 'Trace', 'T', '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H13a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h4.5"/>')}
        <span className="tool-sep" />
        <button className="icon-btn" disabled={at <= 0} onClick={() => step(-1)} {...tip('Previous page', '←', 'right')}><Icon svg='<path d="m7 14 5-5 5 5"/>' size={16} stroke={2} /></button>
        <span className="present-page">{at + 1} / {pages.length}</span>
        <button className="icon-btn" disabled={at >= pages.length - 1} onClick={() => step(1)} {...tip('Next page', '→', 'right')}><Icon svg='<path d="m7 10 5 5 5-5"/>' size={16} stroke={2} /></button>
        <span className="tool-sep" />
        <button className="tool" onClick={(e) => { e.currentTarget.blur(); flipLens(); }} {...tip(lens === 'logical' ? 'Switch to Physical' : 'Switch to Logical', 'P', 'right')}><Icon svg='<path d="m12 4 8 4.2-8 4.2-8-4.2z"/><path d="m4 12.4 8 4.2 8-4.2"/><path d="m4 16.4 8 4.2 8-4.2"/>' size={20} /></button>
        <button className="tool" onClick={stopPresenting} {...tip('Exit', 'Esc', 'right')}><Icon svg='<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>' size={20} /></button>
      </div>
    </>
  );
}
