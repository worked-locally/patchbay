import { download } from './file';
import { embedFonts } from '../fonts/fonts';

export interface ExportOptions {
  background: boolean;
  name: string;
}

/**
 * Builds a standalone SVG from the live canvas: drops interaction-only parts,
 * resets pan and zoom, and fits the viewBox to the drawing.
 */
export function buildSvg(svg: SVGSVGElement, o: ExportOptions): string | null {
  const world = svg.querySelector('[data-world]') as SVGGElement | null;
  if (!world || !world.childNodes.length) return null;
  const bb = world.getBBox();
  if (!bb.width || !bb.height) return null;
  const pad = 32;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll('[data-export="skip"]').forEach((n) => n.remove());
  clone.querySelectorAll('pattern').forEach((n) => n.remove());
  const cw = clone.querySelector('[data-world]')!;
  cw.setAttribute('transform', '');
  const bg = clone.querySelector('[data-export="background"]');
  const x = bb.x - pad, y = bb.y - pad, w = bb.width + pad * 2, h = bb.height + pad * 2;
  if (bg) {
    if (o.background) { bg.setAttribute('x', String(x)); bg.setAttribute('y', String(y)); bg.setAttribute('width', String(w)); bg.setAttribute('height', String(h)); }
    else bg.remove();
  }
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  clone.setAttribute('width', String(Math.round(w)));
  clone.setAttribute('height', String(Math.round(h)));
  clone.removeAttribute('style');
  clone.setAttribute('color', getComputedStyle(svg).color);
  embedFonts(clone);
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
}

/** Browsers refuse canvases past a size; a very big drawing exports at a lower scale instead of failing. */
export const pngScale = (w: number, h: number, want = 2) => Math.min(want, 16000 / w, 16000 / h, Math.sqrt(100e6 / (w * h)));

const fileName = (name: string, ext: string) => (name || 'diagram').replace(/[^\w.-]+/g, '-') + '.' + ext;

export function exportSvg(svg: SVGSVGElement, o: ExportOptions): boolean {
  const text = buildSvg(svg, o);
  if (!text) return false;
  download(fileName(o.name, 'svg'), new Blob([text], { type: 'image/svg+xml' }));
  return true;
}

export async function exportPng(svg: SVGSVGElement, o: ExportOptions, scale = 2): Promise<boolean> {
  const text = buildSvg(svg, o);
  if (!text) return false;
  const img = new Image();
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('Could not render the diagram.')); img.src = url; });
  const c = document.createElement('canvas');
  scale = pngScale(img.width, img.height, scale);
  c.width = Math.floor(img.width * scale);
  c.height = Math.floor(img.height * scale);
  const ctx = c.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) return false;
  download(fileName(o.name, 'png'), blob);
  return true;
}

/**
 * The drawing on its own, ready to cut regions from for printing: interaction-only parts, the paper sheet,
 * patterns and the canvas background are gone, and pan and zoom are reset so the world sits at its own coordinates.
 */
export function printClone(svg: SVGSVGElement): SVGSVGElement | null {
  const world = svg.querySelector('[data-world]') as SVGGElement | null;
  if (!world || !world.childNodes.length) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll('[data-export="skip"], [data-export="background"], pattern').forEach((n) => n.remove());
  clone.querySelector('[data-world]')!.setAttribute('transform', '');
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.removeAttribute('style');
  clone.removeAttribute('width');
  clone.removeAttribute('height');
  clone.setAttribute('color', getComputedStyle(svg).color);
  embedFonts(clone);
  return clone;
}

/** One region of a print clone as an SVG file in a blob URL (revoke it when done). */
export function regionUrl(clone: SVGSVGElement, r: { x: number; y: number; w: number; h: number }): string {
  clone.setAttribute('viewBox', `${r.x} ${r.y} ${r.w} ${r.h}`);
  clone.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const text = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
  return URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
}
