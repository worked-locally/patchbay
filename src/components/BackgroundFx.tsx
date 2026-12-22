import { useEffect, useRef } from 'react';
import type { Background } from '../model/types';
import type { Viewport } from '../store';
import { useStore } from '../store';

/**
 * Background effects, drawn between the pattern and the diagram and never exported:
 *   dots      → stars twinkle, and now and then a shooting star crosses empty canvas
 *   grid      → circuit pulses run along the grid lines, turning at intersections; sparks flash at random nodes
 *   blueprint → a copier light sweeps the sheet; ghost drafting marks are drawn in and fade
 * Everything pauses while the view moves or a device is dragged, and is off for reduced motion.
 */

/** TEST MODE: effects run back to back so they can be tuned live. Set false for the random, occasional timing. */
export const FX_TEST = false;

const NS = 'http://www.w3.org/2000/svg';
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Canvas calls this on every pan, zoom and drag step; effects hide until things settle. */
const busy = { until: 0 };
export const markFxBusy = () => { busy.until = performance.now() + 260; };

type Pt = { x: number; y: number };
interface Fx { t0: number; dur: number; step: (t: number, now: number) => void; done: () => void }

function el<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent.appendChild(n);
  return n;
}

export function BackgroundFx({ kind, g, dark, vpRef, line }: {
  kind: Background; g: number; dark: boolean; vpRef: React.RefObject<Viewport>; line: string;
}) {
  const root = useRef<SVGGElement>(null);
  const sweep = useRef<SVGRectElement>(null);
  const hiPattern = useRef<SVGPatternElement>(null);
  const hiRect = useRef<SVGRectElement>(null);
  const glow = dark ? '#E0F2FE' : '#0369A1';
  const accent = dark ? '#7DD3FC' : '#0EA5E9';

  useEffect(() => {
    const host = root.current;
    if (!host || kind === 'plain') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const layer = el(host, 'g', {});
    const live: Fx[] = [];
    let raf = 0, last = performance.now(), paused = false;
    const timers: Record<string, number> = {};
    const size = () => { const r = host.ownerSVGElement!.getBoundingClientRect(); return { w: r.width, h: r.height }; };
    const toScreen = (p: Pt) => { const v = vpRef.current!; return { x: p.x * v.zoom + v.x, y: p.y * v.zoom + v.y }; };
    const toWorld = (p: Pt) => { const v = vpRef.current!; return { x: (p.x - v.x) / v.zoom, y: (p.y - v.y) / v.zoom }; };
    /** Is a world point clear of devices (and well clear of the selection)? */
    const clear = (p: Pt, pad = 46) => {
      const s = useStore.getState();
      const sel = new Set(s.selection?.type === 'devices' ? s.selection.ids : []);
      return s.diagram.devices.every((dv) => Math.hypot(dv.x - p.x, dv.y - p.y) > (sel.has(dv.id) ? pad * 2.2 : pad));
    };
    /** A random point on the visible part of the canvas, snapped with `snap`, that is clear of devices. */
    const spot = (snap: (p: Pt) => Pt, margin = 60, pad = 46): Pt | null => {
      const { w, h } = size();
      for (let i = 0; i < 14; i++) {
        const p = snap(toWorld({ x: rand(margin + 70, w - margin - 300), y: rand(margin + 40, h - margin - 40) }));
        if (clear(p, pad)) return p;
      }
      return null;
    };
    const add = (dur: number, step: Fx['step'], done: Fx['done']) => live.push({ t0: performance.now(), dur, step, done });
    const later = (key: string, ms: number) => { timers[key] = performance.now() + ms; };
    const due = (key: string, now: number) => (timers[key] ?? 0) <= now;

    // ---------- dots: stars ----------
    const dot = (p: Pt) => ({ x: Math.round((p.x - g / 2) / g) * g + g / 2, y: Math.round((p.y - g / 2) / g) * g + g / 2 });
    const twinkle = () => {
      const p = spot(dot, 30, 40);
      if (!p) return;
      const halo = el(layer, 'circle', { r: 0, fill: 'url(#fx-star)', opacity: 0 });
      const core = el(layer, 'circle', { r: 0, fill: glow, opacity: 0 });
      const dur = rand(2200, 3200), peak = rand(0.45, 0.75);
      add(dur, (t) => {
        const k = Math.pow(Math.sin(Math.PI * t), 2) * peak, s = toScreen(p), z = Math.min(1.6, Math.max(0.6, vpRef.current!.zoom));
        halo.setAttribute('cx', `${s.x}`); halo.setAttribute('cy', `${s.y}`); halo.setAttribute('r', `${(5 + 5 * k) * z}`); halo.setAttribute('opacity', `${k * (dark ? 0.32 : 0.2)}`);
        core.setAttribute('cx', `${s.x}`); core.setAttribute('cy', `${s.y}`); core.setAttribute('r', `${(0.9 + 1.3 * k) * z}`); core.setAttribute('opacity', `${0.12 + 0.5 * k}`);
      }, () => { halo.remove(); core.remove(); });
    };
    const shootingStar = () => {
      const { w, h } = size();
      const dir = { x: pick([-1, 1]), y: rand(0.45, 0.75) };
      const n = Math.hypot(dir.x, dir.y); dir.x /= n; dir.y /= n;
      const len = rand(260, 420), tail = rand(70, 110);
      // Try a few starts: the whole streak must cross empty canvas and stay on screen.
      for (let i = 0; i < 12; i++) {
        const a = dot(toWorld({ x: dir.x > 0 ? rand(80, w * 0.55) : rand(w * 0.45, w - 340), y: rand(60, h * 0.45) }));
        const sa = toScreen(a), sb = { x: sa.x + dir.x * len, y: sa.y + dir.y * len };
        if (sb.x < 70 || sb.x > w - 330 || sb.y > h - 40) continue;
        let ok = true;
        for (let j = 0; j <= 10 && ok; j++) ok = clear(toWorld({ x: sa.x + (sb.x - sa.x) * j / 10, y: sa.y + (sb.y - sa.y) * j / 10 }), 60);
        if (!ok) continue;
        const id = `fx-ss-${Math.random().toString(36).slice(2, 8)}`;
        const grad = el(layer, 'linearGradient', { id, gradientUnits: 'userSpaceOnUse' });
        el(grad, 'stop', { offset: 0, 'stop-color': glow, 'stop-opacity': 0 });
        el(grad, 'stop', { offset: 1, 'stop-color': glow, 'stop-opacity': 1 });
        const streak = el(layer, 'line', { stroke: `url(#${id})`, 'stroke-width': 1.4, 'stroke-linecap': 'round' });
        const head = el(layer, 'circle', { r: 1.6, fill: glow });
        const headHalo = el(layer, 'circle', { r: 6, fill: 'url(#fx-star)' });
        const wa = a;
        add(rand(750, 950), (t) => {
          const s0 = toScreen(wa), e = ease(t);
          const hx = s0.x + dir.x * len * e, hy = s0.y + dir.y * len * e;
          const tl = tail * Math.min(1, t * 3) * (1 - Math.max(0, t - 0.7) / 0.3 * 0.6);
          const tx = hx - dir.x * tl, ty = hy - dir.y * tl;
          const op = Math.min(1, t * 6) * (1 - Math.pow(Math.max(0, t - 0.6) / 0.4, 1.5)) * (dark ? 0.55 : 0.4);
          for (const [k, v] of [['x1', tx], ['y1', ty], ['x2', hx], ['y2', hy]] as const) { streak.setAttribute(k, `${v}`); grad.setAttribute(k, `${v}`); }
          streak.setAttribute('opacity', `${op}`);
          head.setAttribute('cx', `${hx}`); head.setAttribute('cy', `${hy}`); head.setAttribute('opacity', `${op}`);
          headHalo.setAttribute('cx', `${hx}`); headHalo.setAttribute('cy', `${hy}`); headHalo.setAttribute('opacity', `${op * 0.6}`);
        }, () => { grad.remove(); streak.remove(); head.remove(); headHalo.remove(); });
        return;
      }
    };

    // ---------- grid: circuit pulses ----------
    const node = (p: Pt) => ({ x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g });
    const pulse = () => {
      const start = spot(node, 40, 30);
      if (!start) return;
      const dirs: Pt[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
      let d = pick(dirs);
      const path: Pt[] = [start];
      const cells = Math.round(rand(14, 30));
      for (let i = 0; i < cells; i++) {
        const p = path[path.length - 1];
        if (i > 1 && Math.random() < 0.3) d = Math.random() < 0.5 ? { x: d.y, y: -d.x } : { x: -d.y, y: d.x };
        let next = { x: p.x + d.x * g, y: p.y + d.y * g };
        if (!clear(next, 40)) { d = { x: d.y, y: -d.x }; next = { x: p.x + d.x * g, y: p.y + d.y * g }; if (!clear(next, 40)) break; }
        path.push(next);
      }
      if (path.length < 6) return;
      const TAIL = 7;
      const segs = Array.from({ length: TAIL + 1 }, () => el(layer, 'line', { stroke: accent, 'stroke-width': 1.8, 'stroke-linecap': 'round', opacity: 0 }));
      const head = el(layer, 'circle', { r: 2, fill: glow, opacity: 0 });
      const halo = el(layer, 'circle', { r: 7, fill: 'url(#fx-pulse)', opacity: 0 });
      const pads: SVGCircleElement[] = [];
      const speed = rand(7, 10); // cells per second
      const travel = (path.length - 1) / speed * 1000, fade = 700;
      let lastPad = 0;
      add(travel + fade, (t) => {
        const ms = t * (travel + fade), pos = Math.min(path.length - 1, (ms / 1000) * speed);
        const out = ms > travel ? 1 - (ms - travel) / fade : 1;
        const i = Math.floor(pos);
        const at = (q: number): Pt => {
          const k = Math.max(0, Math.min(path.length - 1, q)), j = Math.floor(k), r = k - j;
          const a = path[j], b = path[Math.min(path.length - 1, j + 1)];
          return toScreen({ x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r });
        };
        // The tail: one straight piece per grid cell behind the head (so it turns cleanly), fading with age.
        segs.forEach((sg, n) => {
          const j = Math.floor(pos) - n, q0 = Math.max(j, pos - TAIL, 0), q1 = Math.min(j + 1, pos);
          if (j < 0 || q1 <= q0) { sg.setAttribute('opacity', '0'); return; }
          const a = at(q0), b = at(q1 - 1e-6);
          sg.setAttribute('x1', `${a.x}`); sg.setAttribute('y1', `${a.y}`); sg.setAttribute('x2', `${b.x}`); sg.setAttribute('y2', `${b.y}`);
          const age = (pos - (q0 + q1) / 2) / TAIL;
          sg.setAttribute('opacity', `${Math.pow(Math.max(0, 1 - age), 1.5) * out * (dark ? 0.32 : 0.24)}`);
        });
        const hp = at(pos);
        head.setAttribute('cx', `${hp.x}`); head.setAttribute('cy', `${hp.y}`); head.setAttribute('opacity', `${out * 0.38}`);
        halo.setAttribute('cx', `${hp.x}`); halo.setAttribute('cy', `${hp.y}`); halo.setAttribute('opacity', `${out * 0.22}`);
        // A solder pad glints where the signal turns.
        if (i > lastPad && i > 0 && i < path.length - 1) {
          lastPad = i;
          const a = path[i - 1], b = path[i], c2 = path[i + 1];
          if ((b.x - a.x) * (c2.y - b.y) - (b.y - a.y) * (c2.x - b.x) !== 0) pads.push(el(layer, 'circle', { r: 2.4, fill: 'none', stroke: accent, 'stroke-width': 1.2, 'data-w': `${b.x},${b.y}`, 'data-t': `${ms}` }));
        }
        for (const pd of pads) {
          const [wx, wy] = pd.getAttribute('data-w')!.split(',').map(Number), age = (ms - Number(pd.getAttribute('data-t'))) / 900;
          const s = toScreen({ x: wx, y: wy });
          pd.setAttribute('cx', `${s.x}`); pd.setAttribute('cy', `${s.y}`); pd.setAttribute('opacity', `${Math.max(0, 1 - age) * 0.28 * out}`);
        }
      }, () => { segs.forEach((s) => s.remove()); head.remove(); halo.remove(); pads.forEach((p) => p.remove()); });
    };

    /** A spark: a tiny flash at a grid intersection that throws a few short lines and dies. */
    const spark = () => {
      const p = spot(node, 40, 44);
      if (!p) return;
      const n = Math.round(rand(4, 6)), base = rand(0, Math.PI * 2);
      const rays = Array.from({ length: n }, (_, i) => ({
        a: base + (i / n) * Math.PI * 2 + rand(-0.35, 0.35), len: rand(5, 11),
        ln: el(layer, 'line', { stroke: glow, 'stroke-width': 1.1, 'stroke-linecap': 'round', opacity: 0 }),
      }));
      const flash = el(layer, 'circle', { r: 0, fill: 'url(#fx-pulse)', opacity: 0 });
      add(rand(320, 450), (t) => {
        const s = toScreen(p), z = Math.min(1.5, Math.max(0.6, vpRef.current!.zoom)), out = 1 - t;
        flash.setAttribute('cx', `${s.x}`); flash.setAttribute('cy', `${s.y}`);
        flash.setAttribute('r', `${(3 + 6 * Math.min(1, t * 4)) * z}`); flash.setAttribute('opacity', `${Math.pow(out, 2) * 0.38}`);
        for (const r of rays) {
          const d0 = (2 + r.len * t) * z, d1 = (2 + r.len * Math.min(1, t * 2.2)) * z;
          r.ln.setAttribute('x1', `${s.x + Math.cos(r.a) * d0}`); r.ln.setAttribute('y1', `${s.y + Math.sin(r.a) * d0}`);
          r.ln.setAttribute('x2', `${s.x + Math.cos(r.a) * d1}`); r.ln.setAttribute('y2', `${s.y + Math.sin(r.a) * d1}`);
          r.ln.setAttribute('opacity', `${out * (dark ? 0.42 : 0.3)}`);
        }
      }, () => { flash.remove(); rays.forEach((r) => r.ln.remove()); });
    };

    // ---------- blueprint: copier sweep + ghost drafting ----------
    const M = g * 5;
    const major = (p: Pt) => ({ x: Math.round(p.x / M) * M, y: Math.round(p.y / M) * M });
    const copier = () => {
      const { w } = size();
      const band = Math.max(90, w * 0.075);
      const r = sweep.current, hi = hiRect.current;
      if (!r || !hi) return;
      add(rand(5200, 6800), (t) => {
        const x = -band + (w + band * 2) * t - band;
        r.setAttribute('x', `${x}`); r.setAttribute('width', `${band * 2}`);
        const env = Math.min(1, t * 8, (1 - t) * 8);
        r.setAttribute('opacity', `${env}`);
        hi.setAttribute('opacity', `${env * (dark ? 0.14 : 0.11)}`);
      }, () => { r.setAttribute('opacity', '0'); hi.setAttribute('opacity', '0'); });
    };
    const ghost = () => {
      const p = spot(major, 80, 130);
      if (!p) return;
      const grp = el(layer, 'g', { opacity: 0 });
      const ink = { stroke: dark ? '#BAE6FD' : '#1E40AF', 'stroke-width': 1, fill: 'none', 'vector-effect': 'non-scaling-stroke', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 };
      const parts: SVGPathElement[] = [];
      let label: SVGTextElement | null = null;
      const kindOf = pick(['dim', 'dim', 'cross']);
      if (kindOf === 'dim') {
        const horiz = Math.random() < 0.6, n = Math.round(rand(2, 4)), L = n * M, o = M * 0.5, tk = 7;
        // Extension lines, then the dimension line with ticks, then the figure.
        if (horiz) {
          parts.push(el(grp, 'path', { ...ink, d: `M${p.x} ${p.y + 6}V${p.y - o - 8}M${p.x + L} ${p.y + 6}V${p.y - o - 8}` }));
          parts.push(el(grp, 'path', { ...ink, d: `M${p.x} ${p.y - o}H${p.x + L}` }));
          parts.push(el(grp, 'path', { ...ink, d: `M${p.x - tk} ${p.y - o + tk}L${p.x + tk} ${p.y - o - tk}M${p.x + L - tk} ${p.y - o + tk}L${p.x + L + tk} ${p.y - o - tk}` }));
          label = el(grp, 'text', { x: p.x + L / 2, y: p.y - o - 6, 'text-anchor': 'middle' });
        } else {
          parts.push(el(grp, 'path', { ...ink, d: `M${p.x - 6} ${p.y}H${p.x + o + 8}M${p.x - 6} ${p.y + L}H${p.x + o + 8}` }));
          parts.push(el(grp, 'path', { ...ink, d: `M${p.x + o} ${p.y}V${p.y + L}` }));
          parts.push(el(grp, 'path', { ...ink, d: `M${p.x + o - tk} ${p.y + tk}L${p.x + o + tk} ${p.y - tk}M${p.x + o - tk} ${p.y + L + tk}L${p.x + o + tk} ${p.y + L - tk}` }));
          label = el(grp, 'text', { x: p.x + o + 8, y: p.y + L / 2 + 4, 'text-anchor': 'start' });
        }
        label.textContent = pick([`${n * 4}'-0"`, `${n * 1200}`, `${n * 600} mm`, `${n}U`]);
      } else {
        const R = M * 0.32;
        parts.push(el(grp, 'path', { ...ink, d: `M${p.x + R} ${p.y}A${R} ${R} 0 1 1 ${p.x - R} ${p.y}A${R} ${R} 0 1 1 ${p.x + R} ${p.y}` }));
        parts.push(el(grp, 'path', { ...ink, d: `M${p.x - R * 1.6} ${p.y}H${p.x + R * 1.6}M${p.x} ${p.y - R * 1.6}V${p.y + R * 1.6}` }));
        label = el(grp, 'text', { x: p.x + R + 6, y: p.y - R - 4, 'text-anchor': 'start' });
        label.textContent = pick(['A1', 'B2', 'C3', 'REF', 'DET 4', 'IDF-2']);
      }
      label.setAttribute('font-size', '10');
      label.setAttribute('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
      label.setAttribute('letter-spacing', '0.04em');
      label.setAttribute('fill', dark ? '#BAE6FD' : '#1E40AF');
      label.setAttribute('opacity', '0');
      const draw = 1600, hold = 1600, fade = 1100, total = draw + hold + fade;
      add(total, (t) => {
        const ms = t * total, v = vpRef.current!;
        grp.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.zoom})`);
        grp.setAttribute('opacity', `${(ms > draw + hold ? 1 - (ms - draw - hold) / fade : 1) * (dark ? 0.4 : 0.32)}`);
        // The invisible pen draws each stroke in turn.
        parts.forEach((pt, i) => {
          const k = Math.max(0, Math.min(1, (ms / draw) * parts.length - i));
          pt.setAttribute('stroke-dashoffset', `${1 - ease(k)}`);
        });
        label!.setAttribute('opacity', `${Math.max(0, Math.min(1, (ms - draw * 0.8) / 400))}`);
      }, () => grp.remove());
    };

    const spawn = (now: number) => {
      const quiet = (k: string) => !live.some((f) => (f as Fx & { k?: string }).k === k);
      const tagLast = (k: string) => { const f = live[live.length - 1]; if (f) (f as Fx & { k?: string }).k = k; };
      if (kind === 'dots') {
        const stars = live.filter((f) => (f as Fx & { k?: string }).k === 'tw').length;
        if (due('tw', now) && stars < 7) { const n = live.length; twinkle(); if (live.length > n) tagLast('tw'); later('tw', FX_TEST ? rand(200, 650) : rand(1500, 5000)); }
        if (due('ss', now) && quiet('ss')) { const n = live.length; shootingStar(); if (live.length > n) tagLast('ss'); later('ss', FX_TEST ? rand(2200, 4200) : rand(180000, 480000)); }
      } else if (kind === 'grid') {
        const n = live.length;
        const pulses = live.filter((f) => (f as Fx & { k?: string }).k === 'pu').length;
        if (due('pu', now) && pulses < 6) { pulse(); if (live.length > n) tagLast('pu'); later('pu', FX_TEST ? rand(300, 1100) : rand(15000, 45000)); }
        if (due('sp', now)) { const m = live.length; spark(); if (live.length > m) tagLast('sp'); later('sp', FX_TEST ? rand(700, 2000) : rand(20000, 60000)); }
      } else if (kind === 'blueprint') {
        // Two independent clocks, so the sweep and the drafting marks sometimes overlap and sometimes take turns.
        if (due('cp', now) && quiet('cp')) { const n = live.length; copier(); if (live.length > n) tagLast('cp'); later('cp', FX_TEST ? rand(6000, 11000) : rand(90000, 240000)); }
        if (due('gh', now) && live.filter((f) => (f as Fx & { k?: string }).k === 'gh').length < 2) { const n = live.length; ghost(); if (live.length > n) tagLast('gh'); later('gh', FX_TEST ? rand(1800, 5200) : rand(60000, 180000)); }
      }
    };
    if (!FX_TEST) { later('sp', rand(8000, 20000)); later('ss', rand(60000, 180000)); later('cp', rand(20000, 60000)); later('gh', rand(15000, 45000)); later('pu', rand(4000, 12000)); }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = now - last; last = now;
      const isBusy = now < busy.until || document.hidden;
      if (isBusy) {
        // Freeze: push every clock forward so nothing jumps when the view settles.
        for (const f of live) f.t0 += dt;
        for (const k of Object.keys(timers)) timers[k] += dt;
        if (!paused) { paused = true; host.style.opacity = '0'; }
        return;
      }
      if (paused) { paused = false; host.style.opacity = '1'; }
      const v = vpRef.current!;
      if (hiPattern.current) hiPattern.current.setAttribute('patternTransform', `translate(${v.x} ${v.y}) scale(${v.zoom})`);
      spawn(now);
      for (let i = live.length - 1; i >= 0; i--) {
        const f = live[i], t = (now - f.t0) / f.dur;
        if (t >= 1) { f.done(); live.splice(i, 1); continue; }
        f.step(Math.max(0, t), now);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); live.forEach((f) => f.done()); layer.remove(); host.style.opacity = '1'; };
  }, [kind, g, dark, glow, accent, vpRef]);

  if (kind === 'plain') return null;
  return (
    <g ref={root} data-export="skip" pointerEvents="none" style={{ transition: 'opacity .25s' }}>
      <defs>
        <radialGradient id="fx-star">
          <stop offset="0" stopColor={glow} stopOpacity={0.9} />
          <stop offset=".35" stopColor={accent} stopOpacity={0.35} />
          <stop offset="1" stopColor={accent} stopOpacity={0} />
        </radialGradient>
        <radialGradient id="fx-pulse">
          <stop offset="0" stopColor={glow} stopOpacity={0.9} />
          <stop offset="1" stopColor={accent} stopOpacity={0} />
        </radialGradient>
        {kind === 'blueprint' && (
          <>
            <pattern ref={hiPattern} id="fx-bp-hi" width={g * 5} height={g * 5} patternUnits="userSpaceOnUse">
              {[1, 2, 3, 4].map((i) => <path key={i} d={`M${g * i} 0V${g * 5}M0 ${g * i}H${g * 5}`} stroke={line} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />)}
              <path d={`M${g * 5} 0H0V${g * 5}`} fill="none" stroke={line} strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
            </pattern>
            <linearGradient id="fx-sweep-g" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity={0} />
              <stop offset=".5" stopColor="#fff" stopOpacity={1} />
              <stop offset="1" stopColor="#fff" stopOpacity={0} />
            </linearGradient>
            <mask id="fx-sweep-mask" maskUnits="userSpaceOnUse" x="-10000" y="-10000" width="30000" height="30000">
              <rect ref={sweep} x={-2000} y={0} width={1} height="100%" fill="url(#fx-sweep-g)" opacity={0} />
            </mask>
          </>
        )}
      </defs>
      {kind === 'blueprint' && (
        <>
          <rect ref={hiRect} width="100%" height="100%" fill="url(#fx-bp-hi)" mask="url(#fx-sweep-mask)" opacity={0} />
          <rect width="100%" height="100%" fill={accent} opacity={dark ? 0.02 : 0.017} mask="url(#fx-sweep-mask)" />
        </>
      )}
    </g>
  );
}
