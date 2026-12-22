import { useEffect, useMemo, useRef, useState } from 'react';
import { KINDS } from '../model/catalog';
import { ICONS } from '../model/icons';
import { overlayOf, overlayTitle, TUNNELS } from '../model/tunnels';
import { useStore } from '../store';
import { canvasApi } from './Canvas';

interface Hit {
  key: string;
  kind: 'device' | 'link' | 'vlan' | 'item';
  pageId: string;
  icon: string;
  title: string;
  sub: string;
  id: string | number;
  score: number;
}

const ITEM_ICON = {
  zone: '<rect x="6" y="9" width="36" height="30" rx="7"/><path d="M6 17h36"/>',
  shape: '<rect x="8" y="12" width="20" height="20" rx="3"/><circle cx="31" cy="29" r="10"/>',
  note: '<path d="M10 12h28M10 22h28M10 32h18"/>',
};

/** Ctrl+K: find devices, links and VLANs on every page, then jump there. */
export function SearchPalette() {
  const open = useStore((s) => s.searchOpen);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setQ(''); setI(0); requestAnimationFrame(() => input.current?.focus()); } }, [open]);

  const hits = useMemo(() => {
    if (!open || !q.trim()) return [] as Hit[];
    const st = useStore.getState();
    const p = st.project();
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const match = (fields: (string | number | undefined)[]) => {
      const hay = fields.filter((x) => x !== undefined && x !== '').map((x) => String(x).toLowerCase());
      let sc = 0;
      for (const w of words) {
        const at = hay.findIndex((h) => h.includes(w));
        if (at < 0) return 0;
        sc += hay[at].startsWith(w) ? 3 : 1;
        sc += at === 0 ? 2 : 0;
      }
      return sc;
    };
    const out: Hit[] = [];
    for (const page of p.pages) {
      const devs = new Map(page.devices.map((x) => [x.id, x]));
      const multi = p.pages.length > 1 ? `${page.name} · ` : '';
      for (const x of page.devices) {
        const sc = match([x.hostname, x.ip, KINDS[x.kind].label, x.model, x.serial, x.location, x.notes, x.circuit?.circuitId, x.circuit?.provider]);
        if (sc) out.push({ key: `${page.id}:${x.id}`, kind: 'device', pageId: page.id, icon: ICONS[x.kind].svg, title: x.hostname || KINDS[x.kind].label, sub: `${multi}${KINDS[x.kind].label}${x.ip ? ' · ' + x.ip : ''}`, id: x.id, score: sc + 1 });
      }
      for (const l of page.links) {
        const a = devs.get(l.a)?.hostname ?? '?', b = devs.get(l.b)?.hostname ?? '?';
        const ov = overlayOf(page, l);
        const sc = match([`${a} ${b}`, l.aPort, l.bPort, l.aIp, l.bIp, l.subnet, l.notes, ov?.name, ov && TUNNELS[ov.type].label, ov && 'tunnel']);
        if (sc) out.push({ key: `${page.id}:${l.id}`, kind: 'link', pageId: page.id, icon: '<path d="M10 38c0-16 28-12 28-28"/><circle cx="10" cy="38" r="3.5"/><circle cx="38" cy="10" r="3.5"/>', title: `${a} ${l.aPort} → ${b} ${l.bPort}`, sub: `${multi}${ov ? `Tunnel · ${overlayTitle(ov)}` : `Link · ${l.mode}`}${l.subnet ? ' · ' + l.subnet : ''}`, id: l.id, score: sc });
      }
      for (const it of page.items ?? []) {
        if (!it.text?.trim()) continue;
        const sc = match([it.text]);
        const what = it.type === 'zone' ? 'Zone' : it.type === 'note' ? 'Note' : 'Shape';
        if (sc) out.push({ key: `${page.id}:${it.id}`, kind: 'item', pageId: page.id, icon: ITEM_ICON[it.type], title: it.text.split('\n')[0].slice(0, 60), sub: `${multi}${what}`, id: it.id, score: sc });
      }
    }
    for (const v of p.vlans) {
      const sc = match([`vlan ${v.id}`, String(v.id), v.name, v.subnet, v.gateway, v.notes]);
      if (sc) out.push({ key: `vlan:${v.id}`, kind: 'vlan', pageId: st.pageId, icon: `<rect x="8" y="8" width="32" height="32" rx="9" fill="${v.color}" stroke="none"/>`, title: `VLAN ${v.id} ${v.name}`, sub: `VLAN${v.subnet ? ' · ' + v.subnet : ''} · highlights its links`, id: v.id, score: sc });
    }
    return out.sort((x, y) => y.score - x.score).slice(0, 40);
  }, [q, open]);

  if (!open) return null;
  const close = () => useStore.getState().setSearchOpen(false);
  const go = (h: Hit | undefined) => {
    if (!h) return;
    const st = useStore.getState();
    close();
    if (h.kind === 'vlan') { st.setTableOpen(true); st.setHighlightVlan(h.id as number); return; }
    const jump = () => (h.kind === 'device' ? canvasApi.reveal(h.id as string) : h.kind === 'item' ? canvasApi.revealItem(h.id as string) : canvasApi.revealLink(h.id as string));
    if (h.pageId !== st.pageId) { st.switchPage(h.pageId); requestAnimationFrame(() => requestAnimationFrame(jump)); }
    else jump();
  };
  return (
    <div className="palette-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="palette panel" role="dialog" aria-label="Search the canvas">
        <div className="help-search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
          <input ref={input} value={q} placeholder="Find a hostname, IP, VLAN, port, zone or note" aria-label="Search the canvas"
            role="combobox" aria-expanded={hits.length > 0} aria-controls="palette-list" aria-activedescendant={hits[i] ? `hit-${i}` : undefined}
            onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(hits.length - 1, i + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, i - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); go(hits[i]); }
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
            }} />
        </div>
        {q.trim() && (
          <div className="palette-list" id="palette-list" role="listbox">
            {!hits.length && <p className="muted small">Nothing on any page matches "{q}".</p>}
            {hits.map((h, n) => (
              <button key={h.key} id={`hit-${n}`} role="option" aria-selected={n === i} className={'palette-item' + (n === i ? ' on' : '')}
                onPointerMove={() => setI(n)} onClick={() => go(h)}>
                <svg className="pi-icon" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: h.icon }} />
                <span className="pi-text"><span className="pi-title">{h.title}</span><span className="pi-sub">{h.sub}</span></span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
