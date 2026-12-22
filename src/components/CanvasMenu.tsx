import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { childZones, lockedSet } from '../model/items';
import { KINDS } from '../model/catalog';
import { hasFaceplate } from '../model/faceplate';
import { canTunnel } from '../model/tunnels';
import { effectiveBundles, loomsTouching } from '../geometry/bundles';
import { selItems, useStore } from '../store';
import { KEYS, Kbd } from '../ui/shortcuts';
import { tidyUp } from '../ui/tidy';
import { canvasApi } from './Canvas';

export interface MenuAt { x: number; y: number; wx: number; wy: number }

type Entry = { label: string; k?: string; run: () => void; disabled?: boolean; danger?: boolean } | 'sep';

/** Right-click menu for the canvas, in the same style as the page-tab menu. */
export function CanvasMenu({ at, onClose, onSay }: { at: MenuAt; onClose: () => void; onSay: (t: string) => void }) {
  const s = useStore();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.x, top: at.y });
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.canvas-menu')) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    window.addEventListener('blur', onClose);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); window.removeEventListener('blur', onClose); };
  }, [onClose]);
  // Keep the whole menu on screen.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(at.x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(at.y, window.innerHeight - r.height - 8)) });
  }, [at.x, at.y]);

  const d = s.diagram;
  const sel = s.selection;
  const pageLocked = s.pageLocked();
  const lk = lockedSet(d);
  const ids = sel?.type === 'devices' ? sel.ids : [];
  const its = selItems(sel);
  const chosenItems = (d.items ?? []).filter((x) => its.includes(x.id));
  const things = [...d.devices.filter((x) => ids.includes(x.id)), ...chosenItems];
  const here = { x: at.wx, y: at.wy };
  const act = (fn: () => void) => () => { onClose(); fn(); };
  const paste: Entry = { label: 'Paste here', k: KEYS.paste, disabled: pageLocked || !s.canPaste(), run: act(() => s.paste(here)) };
  let list: Entry[];
  if (sel?.type === 'connector') {
    list = [{ label: 'Delete connector', k: KEYS.delete, danger: true, disabled: pageLocked, run: act(s.deleteSelection) }];
  } else if (sel?.type === 'link') {
    list = [{ label: d.links.find((l) => l.id === sel.id)?.tunnel ? 'Delete tunnel' : 'Delete link', k: KEYS.delete, danger: true, disabled: pageLocked, run: act(s.deleteSelection) }];
  } else if (sel?.type === 'bundle') {
    const hub = effectiveBundles(d).find((b) => b.id === sel.id)?.hub;
    list = [...(hub && hasFaceplate(d.devices.find((x) => x.id === hub)) ? [{ label: 'Open faceplate', run: act(() => s.setFaceplate(hub)) }] : []), { label: 'Unbundle', k: KEYS.bundle, disabled: pageLocked, run: act(() => s.unbundle(sel.id)) }];
  } else if (things.length) {
    const one = things.length === 1;
    const item = one && chosenItems.length === 1 ? chosenItems[0] : undefined;
    const allLocked = things.every((x) => lk.has(x.id));
    const groups = new Set(things.map((x) => x.groupId));
    const oneGroup = groups.size === 1 && !groups.has(undefined);
    const stackable = chosenItems.some((x) => x.type !== 'zone');
    const dev = one && ids.length === 1 ? d.devices.find((x) => x.id === ids[0]) : undefined;
    const inLoom = ids.length > 0 && loomsTouching(d, ids).length > 0;
    const canBundle = ids.length > 1 || (dev && KINDS[dev.kind].family === 'switch') || inLoom;
    const plated = hasFaceplate(dev);
    const tunnels = d.devices.filter((x) => ids.includes(x.id) && canTunnel(x)).length > 1;
    list = [
      ...(plated ? [{ label: dev!.kind === 'cloud' ? 'Open handoffs' : 'Open faceplate', k: KEYS.faceplate, run: act(() => s.setFaceplate(dev!.id)) }] : []),
      ...(tunnels ? [{ label: 'Create tunnels…', k: KEYS.tunnel, disabled: pageLocked, run: act(() => s.setTunnelMaker(true)) }] : []),
      'sep',
      { label: 'Cut', k: KEYS.cut, disabled: pageLocked || allLocked, run: act(() => { s.cutSelection(); }) },
      { label: 'Copy', k: KEYS.copy, run: act(() => { const n = s.copySelection(); if (n) onSay(`Copied ${n} item${n > 1 ? 's' : ''}`); }) },
      paste,
      { label: oneGroup && !one ? 'Duplicate group' : 'Duplicate', k: KEYS.duplicate, disabled: pageLocked, run: act(s.duplicateSelection) },
      'sep',
    ];
    if (item) {
      list.push({ label: item.type === 'zone' ? 'Rename' : item.type === 'note' ? 'Edit text' : 'Edit caption', k: KEYS.edit, disabled: pageLocked || lk.has(item.id), run: act(() => { s.checkpoint(); s.setEditing(item.id); }) });
      if (item.type === 'zone') {
        const kids = childZones(d.items ?? [], item);
        const folded = kids.length ? kids.every((k) => k.collapsed) : !!item.collapsed;
        list.push({ label: kids.length ? (folded ? 'Expand zones inside' : 'Collapse zones inside') : folded ? 'Expand zone' : 'Collapse zone', run: act(() => s.toggleZone(item.id)) });
      }
    }
    if (!one) list.push(oneGroup ? { label: 'Ungroup', k: KEYS.ungroup, disabled: pageLocked, run: act(s.ungroup) } : { label: 'Group', k: KEYS.group, disabled: pageLocked, run: act(s.group) });
    else if (things[0].groupId) list.push({ label: 'Ungroup', k: KEYS.ungroup, disabled: pageLocked, run: act(s.ungroup) });
    list.push({ label: things.every((x) => x.locked) ? 'Unlock' : 'Lock', k: KEYS.lock, run: act(s.toggleLock) });
    if (canBundle) list.push({ label: inLoom ? 'Unbundle links' : 'Bundle links', k: KEYS.bundle, disabled: pageLocked, run: act(() => { if (s.bundleSelection() === 'none') onSay('Nothing to bundle.'); }) });
    if (stackable) list.push({ label: 'Bring forward', k: KEYS.forward, disabled: pageLocked, run: act(() => s.restack(1)) }, { label: 'Send backward', k: KEYS.backward, disabled: pageLocked, run: act(() => s.restack(-1)) });
    list.push('sep', { label: one ? 'Delete' : `Delete ${things.filter((x) => !lk.has(x.id)).length}`, k: KEYS.delete, danger: true, disabled: pageLocked || allLocked, run: act(s.deleteSelection) });
  } else {
    list = [
      paste,
      { label: 'Select all', k: KEYS.selectAll, run: act(s.selectAll) },
      'sep',
      { label: 'Tidy layout', k: KEYS.tidy, disabled: pageLocked || !d.devices.length, run: act(() => { if (!tidyUp()) onSay('Already tidy.'); }) },
      { label: 'Fit to screen', k: KEYS.fit, run: act(() => canvasApi.fit()) },
    ];
  }
  // No separator at either end or twice in a row.
  list = list.filter((e, i, a) => e !== 'sep' || (i > 0 && i < a.length - 1 && a[i - 1] !== 'sep'));

  return createPortal(
    <div ref={ref} className="menu panel canvas-menu" role="menu" style={pos} onContextMenu={(e) => e.preventDefault()}>
      {list.map((e, i) => e === 'sep'
        ? <div key={i} className="menu-sep" role="separator" />
        : <button key={i} role="menuitem" className={e.danger ? 'danger' : ''} disabled={e.disabled} onClick={e.run}><span>{e.label}</span>{e.k && <Kbd k={e.k} />}</button>)}
    </div>,
    document.body,
  );
}
