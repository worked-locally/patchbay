import { useEffect, useRef, useState } from 'react';
import { CABLES, END_USER, freePorts, isVirtual, KINDS, SPEEDS, VLAN_PALETTE } from '../model/catalog';
import { ICONS } from '../model/icons';
import { overlayOf, overlayTitle, TUNNELS } from '../model/tunnels';
import { canvasApi } from './Canvas';
import type { CableType, Device, Link, LinkMode, Speed, Vlan } from '../model/types';
import { download } from '../io/file';
import { zonePath } from '../model/items';
import { allowedCables, allowedSpeeds, mediaProblem } from '../model/media';
import { useStore } from '../store';
import { KEYS, tip } from '../ui/shortcuts';
import { Icon } from './Chrome';
import { nextVlanId, VlanIdInput } from './VlanFields';

type Sheet = 'vlans' | 'devices' | 'links';
import { uiScale } from '../ui/scale';
const MIN_H = 160;

const csvCell = (v: string | number | undefined) => {
  const t = String(v ?? '');
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** Records drawer: a table view of the diagram's own data, kept in sync both ways. */
export function TableDrawer() {
  const open = useStore((s) => s.tableOpen);
  const [h, setH] = useState(() => Number(localStorage.getItem('patchbay-table-h')) || 300);
  const [sheet, setSheetState] = useState<Sheet>(() => (localStorage.getItem('patchbay-sheet') as Sheet) || 'vlans');
  const setSheet = (x: Sheet) => { localStorage.setItem('patchbay-sheet', x); setSheetState(x); };
  const drag = useRef<{ y: number; h: number } | null>(null);

  // On a short window the drawer gives way, so the toolbar above it still fits.
  const [, setWindowH] = useState(window.innerHeight);
  useEffect(() => { const on = () => setWindowH(window.innerHeight); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, []);
  const fit = Math.min(h, Math.max(MIN_H, window.innerHeight / uiScale() - 390));
  useEffect(() => {
    document.documentElement.style.setProperty('--drawer-h', open ? `${fit}px` : '0px');
    if (open) localStorage.setItem('patchbay-table-h', String(h));
  }, [open, fit]);
  if (!open) return null;

  return (
    <section className="drawer panel" style={{ height: fit }} aria-label="Records">
      <div className="drawer-grip" role="separator" aria-orientation="horizontal" aria-label="Resize table"
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { y: e.clientY, h: fit }; }}
        onPointerMove={(e) => { if (drag.current) setH(Math.max(MIN_H, Math.min(Math.max(MIN_H, window.innerHeight / uiScale() - 390), drag.current.h - (e.clientY - drag.current.y) / uiScale()))); }}
        onPointerUp={() => { drag.current = null; }} />
      <header className="drawer-head">
        <span className="drawer-title">Records</span>
        <div className="seg" role="tablist" aria-label="Sheet">
          <button className={sheet === 'vlans' ? 'on' : ''} role="tab" aria-selected={sheet === 'vlans'} onClick={() => setSheet('vlans')}>VLANs</button>
          <button className={sheet === 'devices' ? 'on' : ''} role="tab" aria-selected={sheet === 'devices'} onClick={() => setSheet('devices')}>Devices</button>
          <button className={sheet === 'links' ? 'on' : ''} role="tab" aria-selected={sheet === 'links'} onClick={() => setSheet('links')}>Links</button>
        </div>
        {sheet === 'devices' && <DeviceFilter />}
        <span className="grow" />
        <SheetCsv sheet={sheet} />
        <button className="icon-btn" onClick={() => useStore.getState().setTableOpen(false)} {...tip('Close table', KEYS.table)}>
          <Icon svg='<path d="M6 6l12 12M18 6 6 18"/>' size={16} stroke={2} />
        </button>
      </header>
      {sheet === 'vlans' ? <VlanSheet /> : sheet === 'devices' ? <DeviceSheet /> : <LinkSheet />}
    </section>
  );
}

/** End-user devices; everything else counts as network gear. */
export { END_USER };
type DevFilter = 'network' | 'enduser' | 'all';
let filterListeners: (() => void)[] = [];
let devFilter: DevFilter = (typeof localStorage !== 'undefined' && (localStorage.getItem('patchbay-dev-filter') as DevFilter)) || 'all';
function useDevFilter(): [DevFilter, (f: DevFilter) => void] {
  const [, bump] = useState(0);
  useEffect(() => {
    const fn = () => bump((x) => x + 1);
    filterListeners.push(fn);
    return () => { filterListeners = filterListeners.filter((x) => x !== fn); };
  }, []);
  return [devFilter, (f) => { devFilter = f; localStorage.setItem('patchbay-dev-filter', f); filterListeners.forEach((x) => x()); }];
}
const passes = (dev: Device, f: DevFilter) => f === 'all' || (f === 'enduser') === END_USER.has(dev.kind);

function DeviceFilter() {
  const devices = useStore((s) => s.diagram.devices);
  const [f, setF] = useDevFilter();
  const count = (x: DevFilter) => devices.filter((d) => passes(d, x)).length;
  return (
    <div className="seg seg-small" role="radiogroup" aria-label="Show devices">
      {([['network', 'Network'], ['enduser', 'End user'], ['all', 'All']] as [DevFilter, string][]).map(([k, t]) => (
        <button key={k} className={f === k ? 'on' : ''} role="radio" aria-checked={f === k} onClick={() => setF(k)}>{t} <span className="count">{count(k)}</span></button>
      ))}
    </div>
  );
}

function SheetCsv({ sheet }: { sheet: Sheet }) {
  const d = useStore((s) => s.diagram);
  const [f] = useDevFilter();
  const exportCsv = () => {
    const devs = new Map(d.devices.map((x) => [x.id, x]));
    let head: string[], rows: (string | number | undefined)[][];
    if (sheet === 'vlans') {
      head = ['VLAN', 'Name', 'Subnet', 'Gateway', 'DHCP range', 'Notes', 'Color'];
      rows = d.vlans.map((v) => [v.id, v.name, v.subnet, v.gateway, v.dhcp, v.notes, v.color]);
    } else if (sheet === 'devices') {
      head = ['Hostname', 'Type', 'IP', 'Model', 'Serial', 'Location', 'Notes'];
      rows = d.devices.filter((x) => passes(x, f)).map((x) => [x.hostname, KINDS[x.kind].label, x.ip, x.model, x.serial, x.location || zonePath(d, x), x.notes]);
    } else {
      head = ['From', 'From port', 'To', 'To port', 'Mode', 'VLANs', 'Voice VLAN', 'Subnet', 'Cable', 'Speed', 'Overlay', 'Underlay', 'Notes'];
      rows = d.links.map((l) => { const o = overlayOf(d, l), under = o ? [...new Set([o.via?.[l.a], o.via?.[l.b]].map((x) => x && devs.get(x)?.hostname).filter(Boolean))].join(' / ') : ''; return [devs.get(l.a)?.hostname, l.aPort, devs.get(l.b)?.hostname, l.bPort, o ? 'tunnel' : l.mode, l.mode === 'routed' ? '' : l.vlans.join(' '), l.voiceVlan, l.subnet, o ? `${TUNNELS[o.type].label} tunnel` : isVirtual(l, devs) ? 'Virtual (vNIC)' : CABLES[l.cable].label, o ? '' : SPEEDS[l.speed].label, o?.name, under, l.notes]; });
    }
    const text = [head.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\r\n') + '\r\n';
    download(`${(d.name || 'project').replace(/[^\w.-]+/g, '-')}-${sheet}.csv`, new Blob([text], { type: 'text/csv' }));
  };
  return <button className="btn ghost" onClick={exportCsv}>Export CSV</button>;
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}(\/([12]?\d|3[0-2]))?$/;
/** Clicking a row (not a field in it) shows that item on the canvas. */
const rowClick = (fn: () => void) => (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest('input, button, select')) fn(); };

function DeviceSheet() {
  const d = useStore((s) => s.diagram);
  const sel = useStore((s) => s.selection);
  const [f] = useDevFilter();
  const st = useStore.getState;
  const rows = d.devices.filter((x) => passes(x, f)).sort((x, y) => Number(END_USER.has(x.kind)) - Number(END_USER.has(y.kind)) || x.hostname.localeCompare(y.hostname, undefined, { numeric: true }));
  const counts = new Map<string, number>();
  for (const l of d.links) for (const id of new Set([l.a, l.b])) counts.set(id, (counts.get(id) ?? 0) + 1);
  const linkCount = (id: string) => counts.get(id) ?? 0;
  const field = (x: Device, k: 'hostname' | 'ip' | 'model' | 'serial' | 'location' | 'notes', ph = '') => {
    const bad = k === 'ip' ? !!x.ip && !IPV4.test(x.ip) : k === 'hostname' && !x.hostname;
    // A location taken from the zones around the device always shows, in italics.
    return <input className={bad ? 'invalid' : k === 'location' && ph ? 'derived' : ''} value={x[k] ?? ''} placeholder={ph} aria-label={`${x.hostname} ${k}`} spellCheck={k === 'notes'}
      onChange={(e) => st().updateDevice(x.id, { [k]: k === 'ip' ? e.target.value.trim() : e.target.value })} />;
  };
  const on = (id: string) => sel?.type === 'devices' && sel.ids.includes(id);
  return (
    <div className="drawer-body">
      <table className="sheet">
        <thead><tr><th className="c-color" /><th>Hostname</th><th>Type</th><th>IP</th><th>Model</th><th>Serial</th><th>Location</th><th className="c-used">Links</th><th className="c-notes">Notes</th></tr></thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.id} className={on(x.id) ? 'hi' : ''} onClick={rowClick(() => canvasApi.reveal(x.id))}>
              <td className="c-color"><svg className="sheet-icon" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ICONS[x.kind].svg }} /></td>
              <td>{field(x, 'hostname')}</td>
              <td className="muted nowrap">{KINDS[x.kind].label}</td>
              <td className="mono-cell">{field(x, 'ip', KINDS[x.kind].ipOptional ? 'DHCP' : 'required')}</td>
              <td>{field(x, 'model')}</td>
              <td className="mono-cell">{field(x, 'serial')}</td>
              <td>{field(x, 'location', zonePath(d, x))}</td>
              <td className="c-used muted">{linkCount(x.id)}</td>
              <td className="c-notes">{field(x, 'notes')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="muted small sheet-empty">No devices match this filter on this page.</p>}
      <div className="sheet-foot"><span className="muted small">Click a row to find the device on the canvas. Edits here change the diagram, and the other way around.</span></div>
    </div>
  );
}

function LinkSheet() {
  const d = useStore((s) => s.diagram);
  const sel = useStore((s) => s.selection);
  const st = useStore.getState;
  const devs = new Map(d.devices.map((x) => [x.id, x]));
  const name = (id: string) => devs.get(id)?.hostname || '?';
  const onDevice = new Map<string, Link[]>();
  for (const l of d.links) for (const id of [l.a, l.b]) { const list = onDevice.get(id); if (list) list.push(l); else onDevice.set(id, [l]); }
  const rows = [...d.links].sort((x, y) => name(x.a).localeCompare(name(y.a), undefined, { numeric: true }) || x.aPort.localeCompare(y.aPort, undefined, { numeric: true }));
  const port = (l: Link, end: 'a' | 'b') => {
    const dev = devs.get(end === 'a' ? l.a : l.b);
    const value = end === 'a' ? l.aPort : l.bPort;
    if (!dev) return value;
    if (l.tunnel) return <input value={value} aria-label={`${dev.hostname} tunnel interface`} spellCheck={false} onChange={(e) => st().updateLink(l.id, { [end === 'a' ? 'aPort' : 'bPort']: e.target.value })} />;
    return (
      <select value={value} aria-label={`${dev.hostname} port`} onChange={(e) => st().updateLink(l.id, { [end === 'a' ? 'aPort' : 'bPort']: e.target.value })}>
        {[value, ...freePorts(dev, onDevice.get(dev.id) ?? [], l.id, devs.get(end === 'a' ? l.b : l.a)).filter((p) => p !== value)].map((p) => <option key={p}>{p}</option>)}
      </select>
    );
  };
  const vlanDots = (l: Link) => {
    if (l.mode === 'routed') return <span className="muted mono">{l.subnet || (l.tunnel ? '–' : 'routed')}</span>;
    const ids = l.voiceVlan ? [...l.vlans, l.voiceVlan] : l.vlans;
    return (
      <span className="vlan-dots">
        {ids.map((v, i) => <span key={i} className="vd"><span className="dot" style={{ background: d.vlans.find((x) => x.id === v)?.color ?? '#999' }} />{v}{l.voiceVlan === v && i === ids.length - 1 ? ' voice' : ''}</span>)}
      </span>
    );
  };
  return (
    <div className="drawer-body">
      <table className="sheet">
        <thead><tr><th>From</th><th>Port</th><th>To</th><th>Port</th><th>Mode</th><th>VLANs</th><th>Cable</th><th>Speed</th><th className="c-notes">Notes</th></tr></thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l.id} className={sel?.type === 'link' && sel.id === l.id ? 'hi' : ''} onClick={rowClick(() => canvasApi.revealLink(l.id))}>
              <td className="strong nowrap">{name(l.a)}</td>
              <td className="mono-cell">{port(l, 'a')}</td>
              <td className="strong nowrap">{name(l.b)}</td>
              <td className="mono-cell">{port(l, 'b')}</td>
              <td>
                {l.tunnel ? <span className="muted">Tunnel</span> : <select value={l.mode} aria-label="Mode" onChange={(e) => { const mode = e.target.value as LinkMode; st().updateLink(l.id, { mode, vlans: mode === 'access' ? l.vlans.slice(0, 1) : l.vlans }); }}>
                  <option value="access">Access</option><option value="trunk">Trunk</option><option value="routed">Routed</option>
                </select>}
              </td>
              <td>{vlanDots(l)}</td>
              <td>
                {l.tunnel ? <span className="muted nowrap">{overlayOf(d, l) && overlayTitle(overlayOf(d, l)!)}</span> : isVirtual(l, devs) ? <span className="muted">Virtual (vNIC)</span> : (
                  <select value={l.cable} aria-label="Cable" className={mediaProblem(l, devs).cable ? 'invalid' : ''} title={mediaProblem(l, devs).cable} onChange={(e) => st().updateLink(l.id, { cable: e.target.value as CableType })}>
                    {(Object.keys(CABLES) as CableType[]).filter((k) => k === l.cable || allowedCables(l, devs).includes(k)).map((k) => <option key={k} value={k}>{CABLES[k].label}</option>)}
                  </select>
                )}
              </td>
              <td>
                {l.tunnel ? <span className="muted">–</span> : <select value={l.speed} aria-label="Speed" className={mediaProblem(l, devs).speed ? 'invalid' : ''} title={mediaProblem(l, devs).speed} onChange={(e) => st().updateLink(l.id, { speed: e.target.value as Speed })}>
                  {(Object.keys(SPEEDS) as Speed[]).filter((k) => k === l.speed || allowedSpeeds(l, devs).includes(k)).map((k) => <option key={k} value={k}>{SPEEDS[k].label}</option>)}
                </select>}
              </td>
              <td className="c-notes"><input value={l.notes ?? ''} aria-label="Link notes" onChange={(e) => st().updateLink(l.id, { notes: e.target.value })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="muted small sheet-empty">No links on this page yet.</p>}
      <div className="sheet-foot"><span className="muted small">Click a row to find the link. VLANs are edited in the link's panel.</span></div>
    </div>
  );
}

function VlanSheet() {
  const d = useStore((s) => s.diagram);
  const hi = useStore((s) => s.highlightVlan);
  const st = useStore.getState;
  const used = (id: number) => d.links.filter((l) => l.mode !== 'routed' && (l.vlans.includes(id) || l.voiceVlan === id)).length;
  const set = (id: number, patch: Partial<Vlan>) => st().updateVlans(d.vlans.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  const add = () => st().updateVlans([...d.vlans, { id: nextVlanId(d.vlans.map((v) => v.id)), name: 'New VLAN', color: VLAN_PALETTE[d.vlans.length % VLAN_PALETTE.length] }]);
  const text = (v: Vlan, k: 'name' | 'subnet' | 'gateway' | 'dhcp' | 'notes', ph = '') => (
    <input value={v[k] ?? ''} placeholder={ph} aria-label={`VLAN ${v.id} ${k}`} spellCheck={k === 'notes' || k === 'name'} onChange={(e) => set(v.id, { [k]: e.target.value })} />
  );
  return (
    <div className="drawer-body">
      <table className="sheet">
        <thead>
          <tr><th className="c-color" /><th className="c-id">VLAN</th><th>Name</th><th>Subnet</th><th>Gateway</th><th>DHCP range</th><th className="c-used">Used by</th><th className="c-notes">Notes</th><th className="c-x" /></tr>
        </thead>
        <tbody>
          {d.vlans.map((v) => (
            <tr key={v.id} className={hi === v.id ? 'hi' : ''}
              onClick={(e) => { if (!(e.target as HTMLElement).closest('input, button')) st().setHighlightVlan(hi === v.id ? null : v.id); }}>
              <td className="c-color"><input type="color" className="swatch" value={v.color} onChange={(e) => set(v.id, { color: e.target.value })} aria-label={`VLAN ${v.id} color`} /></td>
              <td className="c-id"><VlanIdInput id={v.id} /></td>
              <td>{text(v, 'name')}</td>
              <td>{text(v, 'subnet', '10.0.10.0/24')}</td>
              <td>{text(v, 'gateway', '10.0.10.1')}</td>
              <td>{text(v, 'dhcp', '.100 – .250')}</td>
              <td className="c-used">
                <button className="used" onClick={() => st().setHighlightVlan(hi === v.id ? null : v.id)} {...tip(hi === v.id ? 'Stop highlighting' : 'Highlight on the canvas')}>
                  {used(v.id)} {used(v.id) === 1 ? 'link' : 'links'}
                </button>
              </td>
              <td className="c-notes">{text(v, 'notes')}</td>
              <td className="c-x"><button className="icon-btn" onClick={() => st().updateVlans(d.vlans.filter((x) => x.id !== v.id))} {...tip(`Remove VLAN ${v.id}`)}>×</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="sheet-foot">
        <button className="btn ghost" onClick={add}>Add VLAN</button>
        <span className="muted small">Click a row to highlight its links on the canvas. VLANs are shared by every page.</span>
      </div>
    </div>
  );
}
