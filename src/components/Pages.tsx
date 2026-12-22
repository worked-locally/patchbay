import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store';
import { KEYS, Kbd, tip } from '../ui/shortcuts';
import { Icon } from './Chrome';

const PAGE_MIME = 'application/x-patchbay-page';

/** Page tabs along the bottom, like sheets in a workbook. */
export function PageTabs() {
  const pages = useStore((s) => s.pages);
  const pageId = useStore((s) => s.pageId);
  const st = useStore.getState;
  const [editing, setEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);

  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.page-menu')) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [menu]);

  return (
    <div className="pages panel" role="tablist" aria-label="Pages">
      <div className="pages-scroll">
        {pages.map((p, i) => (
          <div key={p.id} className={'page-tab' + (p.id === pageId ? ' on' : '') + (dropAt === i ? ' drop' : '')}
            role="tab" aria-selected={p.id === pageId} tabIndex={0}
            draggable={editing !== p.id}
            onDragStart={(e) => { e.dataTransfer.setData(PAGE_MIME, p.id); e.dataTransfer.effectAllowed = 'move'; }}
            onDragOver={(e) => { if (e.dataTransfer.types.includes(PAGE_MIME)) { e.preventDefault(); setDropAt(i); } }}
            onDragLeave={() => setDropAt(null)}
            onDrop={(e) => { const id = e.dataTransfer.getData(PAGE_MIME); setDropAt(null); if (id) st().movePage(id, i); }}
            onClick={() => st().switchPage(p.id)}
            onKeyDown={(e) => { if (e.key === 'Enter' && editing !== p.id) st().switchPage(p.id); if (e.key === 'F2') setEditing(p.id); }}
            onDoubleClick={() => setEditing(p.id)}
            onContextMenu={(e) => { e.preventDefault(); setMenu({ id: p.id, x: e.clientX, y: e.clientY }); }}>
            {editing === p.id ? (
              <RenameInput value={p.name} onDone={(v) => { if (v.trim()) st().renamePage(p.id, v.trim()); setEditing(null); }} />
            ) : <span>{p.name}</span>}
            {p.locked && <svg className="page-lock" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-label="Locked"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>}
          </div>
        ))}
      </div>
      <button className="icon-btn page-add" onClick={() => st().addPage()} {...tip('New page', undefined, 'top')}>
        <Icon svg='<path d="M12 6v12M6 12h12"/>' size={16} stroke={2} />
      </button>
      {menu && createPortal(
        // Rendered on <body>: inside the blurred tab bar a fixed menu would be positioned against the bar and land off-screen.
        <div className="menu panel page-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
          <button role="menuitem" onClick={() => { setEditing(menu.id); setMenu(null); }}><span>Rename</span><Kbd k="F2" /></button>
          <button role="menuitem" onClick={() => { st().duplicatePage(menu.id); setMenu(null); }}><span>Duplicate</span></button>
          <button role="menuitem" onClick={() => { st().togglePageLock(menu.id); setMenu(null); }}>
            <span>{pages.find((x) => x.id === menu.id)?.locked ? 'Unlock page' : 'Lock page'}</span>
          </button>
          <button role="menuitem" className="danger" disabled={pages.length < 2} onClick={() => {
            const p = pages.find((x) => x.id === menu.id);
            setMenu(null);
            if (p && confirm(`Delete "${p.name}"? Undo won't bring a page back.`)) st().deletePage(menu.id);
          }}><span>Delete</span></button>
          <div className="menu-head">Switch pages</div>
          <div className="menu-note"><Kbd k={KEYS.prevPage} /> <Kbd k={KEYS.nextPage} /></div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function RenameInput({ value, onDone }: { value: string; onDone: (v: string) => void }) {
  const [v, setV] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <input ref={ref} className="page-input" value={v} size={Math.max(4, v.length)} aria-label="Page name"
      onChange={(e) => setV(e.target.value)} onBlur={() => onDone(v)} onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') onDone(v); if (e.key === 'Escape') onDone(value); }} />
  );
}
