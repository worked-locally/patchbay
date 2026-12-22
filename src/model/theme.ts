import type { Background, CableType, CanvasColors, Theme } from './types';

export interface Palette {
  canvas: string;
  dot: string;
  gridMajor: string;
  gridMinor: string;
  text: string;
  muted: string;
  glyph: string;
  accent: string;
  accentOn: string;
  selFill: string;
  hoverFill: string;
  tagBg: string;
  tagBorder: string;
  flow: string;
  wan: string;
  routed: string;
  /** Physical lens: VM links (vNICs), which have no cable type. */
  virtual: string;
  cable: Record<CableType, string>;
  casing: Record<CableType, string>;
  vlanShift: (hex: string) => string;
}

const lighten = (hex: string, amt: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(v + (255 - v) * amt);
  return '#' + [c(n >> 16), c((n >> 8) & 255), c(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('');
};

/** `a` moved toward `b` by t (0 to 1). */
export const mix = (a: string, b: string, t: number) => {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  return '#' + [16, 8, 0].map((s) => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t).toString(16).padStart(2, '0')).join('');
};

export const PALETTES: Record<Theme, Palette> = {
  light: {
    canvas: '#ECEBE8', dot: '#C3BFB6', gridMajor: 'rgba(28,28,31,.10)', gridMinor: 'rgba(28,28,31,.05)',
    text: '#1C1C1F', muted: '#62626B', glyph: '#1C1C1F', accent: '#4A6FA5', accentOn: '#FFFFFF',
    selFill: 'rgba(74,111,165,.12)', hoverFill: 'rgba(28,28,31,.06)', tagBg: '#FAFAF8', tagBorder: 'rgba(0,0,0,.12)',
    flow: '#FFFFFF', wan: '#9A9AA3', routed: '#475569', virtual: '#8B8B95',
    cable: { copper: '#8C929B', sm: '#E3C65C', om12: '#E29E72', om34: '#6DBBC6', om5: '#A9C47A', dac: '#4A4A52' },
    casing: { copper: '#5E636B', sm: '#A58B3A', om12: '#AD7248', om34: '#3E8791', om5: '#728B4B', dac: '#2A2A2F' },
    vlanShift: (h) => h,
  },
  dark: {
    canvas: '#0A1120', dot: 'rgba(96,165,250,.22)', gridMajor: 'rgba(96,165,250,.16)', gridMinor: 'rgba(96,165,250,.07)',
    text: '#E6EDF7', muted: '#9AA8BC', glyph: '#CFE3FF', accent: '#7CC4E8', accentOn: '#06121F',
    selFill: 'rgba(124,196,232,.14)', hoverFill: 'rgba(148,163,184,.12)', tagBg: '#0F1828', tagBorder: 'rgba(148,163,184,.3)',
    flow: '#E0F2FE', wan: '#64748B', routed: '#CBD5E1', virtual: '#7C8BA1',
    cable: { copper: '#94A3B8', sm: '#E8D07A', om12: '#E9AE86', om34: '#86CDD6', om5: '#BAD08E', dac: '#475569' },
    casing: { copper: '#475569', sm: '#8A6D00', om12: '#9A4A0E', om34: '#00707D', om5: '#4D7C0F', dac: '#1E293B' },
    vlanShift: (h) => lighten(h, 0.18),
  },
};

/** Preset canvas colors per theme; the first is the default. */
export const CANVAS_PRESETS: Record<Theme, string[]> = {
  light: ['#ECEBE8', '#F6F5F2', '#FFFFFF', '#F2F4F7', '#EEF3EC', '#F4F0FA', '#FBF6EC'],
  dark: ['#0A1120', '#0B0B0E', '#111827', '#0D1A15', '#170F1F', '#0F1B26'],
};
/** Preset dot and line colors per theme. */
export const PATTERN_PRESETS: Record<Theme, string[]> = {
  light: ['#C3BFB6', '#B8C0CC', '#A7C4A0', '#C4B5E0', '#E2C28E'],
  dark: ['#3B5A86', '#4B5563', '#2F6B53', '#5B4A7A', '#2B6A8A'],
};

const hexA = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

/** The colors the canvas actually draws with: the theme defaults unless the project overrides them. */
export function canvasColors(c: CanvasColors | undefined, theme: Theme, bg: Background) {
  const P = PALETTES[theme];
  const own = c?.[theme] ?? {};
  const canvas = own.bg ?? (bg === 'plain' && theme === 'light' ? '#FFFFFF' : P.canvas);
  const pat = own.pattern;
  return {
    canvas,
    dot: pat ?? P.dot,
    minor: pat ? hexA(pat, theme === 'light' ? 0.45 : 0.4) : P.gridMinor,
    major: pat ? hexA(pat, theme === 'light' ? 0.9 : 0.8) : P.gridMajor,
  };
}
