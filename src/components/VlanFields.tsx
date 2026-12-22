import { useEffect, useState } from 'react';
import { useStore } from '../store';

/**
 * VLAN ID box: edits locally and commits on Enter or when focus leaves, so the list re-sorts
 * once instead of jumping while you type. A duplicate or out-of-range ID stays red and isn't saved.
 */
export function VlanIdInput({ id, className }: { id: number; className?: string }) {
  const [draft, setDraft] = useState(String(id));
  useEffect(() => setDraft(String(id)), [id]);
  const n = Number(draft);
  const taken = useStore((s) => s.diagram.vlans.some((v) => v.id === n && v.id !== id));
  const bad = !/^\d+$/.test(draft) || n < 1 || n > 4094 || taken;
  const commit = () => {
    if (bad) return;
    useStore.getState().renameVlanId(id, n);
  };
  return (
    <input className={(className ?? '') + (bad ? ' invalid' : '')} inputMode="numeric" value={draft} aria-label="VLAN ID" aria-invalid={bad}
      title={bad ? (taken ? `VLAN ${n} already exists` : 'VLAN IDs run from 1 to 4094') : undefined}
      onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ''))}
      onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setDraft(String(id)); }} />
  );
}

export function nextVlanId(ids: number[]): number {
  const id = Math.max(0, ...ids) + 10;
  return id <= 4094 ? id : [...Array(4094).keys()].map((i) => i + 1).find((x) => !ids.includes(x)) ?? 4094;
}
