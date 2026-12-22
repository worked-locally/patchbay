import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** One tooltip for every element with data-tip: shows the label and, if set, its shortcut. */
export function Tooltip() {
  const [t, setT] = useState<{ text: string; key?: string; x: number; y: number; pos: string; r?: DOMRect } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Keep the tip on screen: flip above (or below) when it would run off an edge, then clamp sideways.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !t?.r) return;
    const m = 8, b = el.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, r = t.r;
    let { pos, x, y } = t;
    if (pos === 'right' && b.right > W - m) { pos = 'top'; x = r.left + r.width / 2; y = r.top - 8; }
    if (pos === 'bottom' && b.bottom > H - m) { pos = 'top'; y = r.top - 8; }
    else if (t.pos === 'top' && b.top < m) { pos = 'bottom'; y = r.bottom + 8; }
    if (pos !== 'right') {
      // Centered tips: slide sideways so both ends stay inside the window.
      const half = b.width / 2;
      x = Math.min(Math.max(x, m + half), W - m - half);
    }
    setT({ ...t, pos, x, y, r: undefined });
  }, [t]);
  useEffect(() => {
    let timer = 0;
    let cur: Element | null = null;
    const over = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.('[data-tip]') ?? null;
      if (el === cur) return;
      cur = el;
      window.clearTimeout(timer);
      setT(null);
      if (!el || e.pointerType === 'touch') return;
      timer = window.setTimeout(() => {
        const r = el.getBoundingClientRect();
        const pos = el.getAttribute('data-tip-pos') ?? 'bottom';
        const x = pos === 'right' ? r.right + 10 : r.left + r.width / 2;
        const y = pos === 'right' ? r.top + r.height / 2 : pos === 'top' ? r.top - 8 : r.bottom + 8;
        setT({ text: el.getAttribute('data-tip')!, key: el.getAttribute('data-key') ?? undefined, x, y, pos, r });
      }, 400);
    };
    const hide = () => { window.clearTimeout(timer); cur = null; setT(null); };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', hide, true);
    window.addEventListener('blur', hide);
    return () => { document.removeEventListener('pointerover', over); document.removeEventListener('pointerdown', hide, true); window.removeEventListener('blur', hide); };
  }, []);
  if (!t) return null;
  return (
    <div ref={box} className={`tooltip tip-${t.pos}`} role="tooltip" style={{ left: t.x, top: t.y }}>
      {t.text}{t.key && <span className="kbd">{t.key}</span>}
    </div>
  );
}
