/**
 * Canvas cursors: the Bibata shapes (see bibata.ts, GPL-3.0) in their stock colors, black on light and
 * white on dark, plus a small accent squircle badge (the toolbar's brush color) saying what the tool will do.
 * Cursors are SVG data URIs at 32 px with a 2x version for sharp screens, published as CSS variables.
 */
import type { Theme } from '../model/types';
import { BIBATA } from './bibata';

type Ink = { ink: string; paper: string; acc: string; on: string; mute: string };
const INK: Record<Theme, Ink> = {
  light: { ink: '#000000', paper: '#FFFFFF', acc: '#4A6FA5', on: '#FFFFFF', mute: '#62626B' },
  dark: { ink: '#FFFFFF', paper: '#000000', acc: '#7CC4E8', on: '#06121F', mute: '#9AA8BC' },
};

/** A Bibata shape on the 32 px cursor grid, in the theme's colors. */
const art = (name: keyof typeof BIBATA, c: Ink, transform = 'scale(.125)') =>
  `<g transform="${transform}">${BIBATA[name].replaceAll('#00FF00', c.ink).replaceAll('#0000FF', c.paper)}</g>`;
const arrow = (c: Ink) => art('arrow', c);
const sq = (x: number, y: number, s: number) => { const r = s / 2; return `M${x + r} ${y}C${x + s * 0.86} ${y} ${x + s} ${y + s * 0.14} ${x + s} ${y + r}S${x + s * 0.86} ${y + s} ${x + r} ${y + s} ${x} ${y + s * 0.86} ${x} ${y + r} ${x + s * 0.14} ${y} ${x + r} ${y}Z`; };
const badge = (c: Ink, g: string, col?: string) => `<path d="${sq(18.5, 18.5, 13)}" fill="${col || c.acc}" stroke="${c.paper}" stroke-width="2"/><g transform="translate(25 25)" fill="none" stroke="${c.on}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${g}</g>`;
/** Smaller than the other shapes and up to the top left, to leave the badge its corner. */
const cross = (c: Ink) => art('cross', c, 'translate(11 11) scale(.085) translate(-128 -128)');

/** name: [draw, hotspot x, hotspot y, system fallback] */
const SET: Record<string, [(c: Ink) => string, number, number, string]> = {
  select: [arrow, 7, 2, 'default'],
  move: [(c) => arrow(c) + badge(c, '<path d="M0-3.8v7.6M-3.8 0h7.6M-1.5-2.3 0-3.8 1.5-2.3M-1.5 2.3 0 3.8 1.5 2.3M-2.3-1.5-3.8 0-2.3 1.5M2.3-1.5 3.8 0 2.3 1.5"/>'), 7, 2, 'move'],
  point: [(c) => art('point', c), 14, 2, 'pointer'],
  mark: [(c) => cross(c) + badge(c, '<path d="M.6-3.6 3.4-.8-.8 3.4H-3.4V.8Z"/>'), 11, 11, 'crosshair'],
  hand: [(c) => art('hand', c), 18, 10, 'grab'],
  grab: [(c) => art('grab', c), 16, 8, 'grabbing'],
  link: [(c) => cross(c) + badge(c, `<path d="M-3.6 3C-.6 3-.8-3 3.2-3"/><circle cx="-3.6" cy="3" r=".9" fill="${c.on}"/><circle cx="3.2" cy="-3" r=".9" fill="${c.on}"/>`), 11, 11, 'crosshair'],
  device: [(c) => cross(c) + badge(c, '<path d="M0-3.4v6.8M-3.4 0h6.8"/>'), 11, 11, 'copy'],
  zone: [(c) => cross(c) + badge(c, '<rect x="-3.8" y="-3.4" width="7.6" height="6.8" rx="1.6" stroke-dasharray="1.8 1.4"/>'), 11, 11, 'crosshair'],
  shape: [(c) => cross(c) + badge(c, '<path d="M0-3.6 3.6 2.8H-3.6Z"/>'), 11, 11, 'crosshair'],
  text: [(c) => art('ibeam', c), 16, 16, 'text'],
  ew: [(c) => art('ew', c), 16, 16, 'ew-resize'],
  ns: [(c) => art('ns', c), 16, 16, 'ns-resize'],
  nwse: [(c) => art('nwse', c), 16, 16, 'nwse-resize'],
  nesw: [(c) => art('nesw', c), 16, 16, 'nesw-resize'],
  pick: [(c) => cross(c) + `<circle cx="11" cy="11" r="6.2" fill="none" stroke="${c.acc}" stroke-width="1.6"/>` + badge(c, `<circle r="3.2"/><circle r="1" fill="${c.on}"/>`), 11, 11, 'crosshair'],
  locked: [(c) => arrow(c) + badge(c, '<rect x="-3" y="-.6" width="6" height="4.4" rx="1"/><path d="M-1.8-.6v-1.6a1.8 1.8 0 013.6 0v1.6"/>', c.mute), 7, 2, 'not-allowed'],
};
export type CursorName = keyof typeof SET;

/** Each cursor as `var(--cur-name)`, for style={{ cursor }}. */
export const CUR = Object.fromEntries(Object.keys(SET).map((k) => [k, `var(--cur-${k})`])) as Record<CursorName, string>;

/** The whole set is drawn a little under full size; art, badges and hotspots shrink together. */
const SIZE = 0.85;

const url = (svg: string, px: number) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 32 32"><g transform="scale(${SIZE})">${svg}</g></svg>`)}")`;

/** Publish the cursor variables for a theme on the page root. */
export function applyCursors(theme: Theme, root: HTMLElement = document.documentElement) {
  const c = INK[theme];
  const sharp = typeof CSS !== 'undefined' && CSS.supports?.('cursor', `image-set(${url('', 32)} 1x) 0 0, auto`);
  for (const [k, [draw, hx, hy, fb]] of Object.entries(SET)) {
    const svg = draw(c), x = +(hx * SIZE).toFixed(1), y = +(hy * SIZE).toFixed(1);
    const v = sharp ? `image-set(${url(svg, 32)} 1x, ${url(svg, 64)} 2x) ${x} ${y}, ${fb}` : `${url(svg, 32)} ${x} ${y}, ${fb}`;
    root.style.setProperty(`--cur-${k}`, v);
  }
}
