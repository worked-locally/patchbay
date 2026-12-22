import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { ARTICLES, COMMON, SHORTCUT_ORDER, SHORTCUTS_ARTICLE, searchHelp, type Article } from '../ui/help';
import { ACTION_LABELS, KEYS, Kbd, tip, type Action } from '../ui/shortcuts';
import { Icon } from './Chrome';
import { useTour } from '../ui/tutorial';

/** Render a paragraph, turning {key:action} into a keycap. */
function Para({ text }: { text: string }) {
  const parts = text.split(/(\{key:\w+\})/g);
  return <p>{parts.map((p, i) => { const m = p.match(/^\{key:(\w+)\}$/); return m ? <Kbd key={i} k={KEYS[m[1] as Action]} /> : <span key={i}>{p}</span>; })}</p>;
}

function ArticleView({ a }: { a: Article }) {
  if (a.id === 'shortcuts')
    return (
      <div className="help-keys">
        {SHORTCUT_ORDER.map((k) => <div key={k} className="help-key"><span>{ACTION_LABELS[k]}</span><Kbd k={KEYS[k]} /></div>)}
        <div className="help-key"><span>Zoom</span><Kbd k="Ctrl+Scroll" /></div>
        <div className="help-key"><span>Pan</span><Kbd k="Space+Drag" /></div>
      </div>
    );
  return <div className="help-body">{a.body.map((t, i) => <Para key={i} text={t} />)}</div>;
}

export function HelpPanel() {
  const open = useStore((s) => s.helpOpen);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setQ(''); setOpenId(null); requestAnimationFrame(() => input.current?.focus()); } }, [open]);
  const results = useMemo(() => searchHelp(q), [q]);
  if (!open) return null;
  const all = [...ARTICLES, SHORTCUTS_ARTICLE];
  const list = q.trim() ? results : COMMON.map((t) => all.find((a) => a.title === t)!).filter(Boolean);
  return (
    <aside className="help panel" aria-label="Help" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); useStore.getState().setHelpOpen(false); } }}>
      <header className="help-head">
        <span className="help-title">Help</span>
        <span className="grow" />
        <button className="icon-btn" onClick={() => useStore.getState().setHelpOpen(false)} {...tip('Close help', KEYS.help)}>
          <Icon svg='<path d="M6 6l12 12M18 6 6 18"/>' size={16} stroke={2} />
        </button>
      </header>
      <div className="help-search">
        <Icon svg='<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>' size={16} />
        <input ref={input} value={q} placeholder="Search help, e.g. bundle, VLAN, export" aria-label="Search help" onChange={(e) => { setQ(e.target.value); setOpenId(null); }} />
      </div>
      <div className="help-list">
        {!q.trim() && <button className="btn solid help-tour" onClick={() => useTour.getState().menu()}>Tutorials: learn by doing</button>}
        {!q.trim() && <div className="help-kicker">Common searches</div>}
        {q.trim() && !list.length && <p className="muted small">Nothing matches "{q}". Try fewer words, like "loom" or "export".</p>}
        {list.map((a) => (
          <div key={a.id} className={'help-item' + (openId === a.id ? ' open' : '')}>
            <button className="help-q" aria-expanded={openId === a.id} onClick={() => setOpenId(openId === a.id ? null : a.id)}>
              <span>{a.title}</span>
              <Icon svg={openId === a.id ? '<path d="m7 14 5-5 5 5"/>' : '<path d="m7 10 5 5 5-5"/>'} size={14} stroke={2} />
            </button>
            {openId === a.id && <ArticleView a={a} />}
          </div>
        ))}
        {!q.trim() && (
          <>
            <div className="help-kicker">All topics</div>
            {all.filter((a) => !COMMON.includes(a.title)).map((a) => (
              <div key={a.id} className={'help-item' + (openId === a.id ? ' open' : '')}>
                <button className="help-q" aria-expanded={openId === a.id} onClick={() => setOpenId(openId === a.id ? null : a.id)}>
                  <span>{a.title}</span>
                  <Icon svg={openId === a.id ? '<path d="m7 14 5-5 5 5"/>' : '<path d="m7 10 5 5 5-5"/>'} size={14} stroke={2} />
                </button>
                {openId === a.id && <ArticleView a={a} />}
              </div>
            ))}
          </>
        )}
      </div>
    </aside>
  );
}

/** Pressed shortcuts, shown for a moment near the bottom of the canvas. */
export function KeyFlash() {
  const on = useStore((s) => s.showKeys);
  const [k, setK] = useState<{ keys: string; label: string; n: number } | null>(null);
  useEffect(() => {
    let t = 0;
    const fn = (e: Event) => {
      const { keys, label } = (e as CustomEvent).detail as { keys: string; label: string };
      setK((prev) => ({ keys, label, n: (prev?.n ?? 0) + 1 }));
      window.clearTimeout(t);
      t = window.setTimeout(() => setK(null), 1200);
    };
    window.addEventListener('pb-key', fn);
    return () => { window.removeEventListener('pb-key', fn); window.clearTimeout(t); };
  }, []);
  if (!on || !k) return null;
  return (
    <div className="keyflash" key={k.n} aria-hidden="true">
      {k.keys.split('+').map((p, i) => <span key={i} className="cap">{p}</span>)}
      <span className="what">{k.label}</span>
    </div>
  );
}
