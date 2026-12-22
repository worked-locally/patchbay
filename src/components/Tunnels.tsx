import { useState } from 'react';
import { canTunnel, guessHub, overlayColor, overlayLinks, overlayOf, overlaySites, TOPOS, tunnelPairs, TUNNEL_TYPES, TUNNELS } from '../model/tunnels';
import { PALETTES } from '../model/theme';
import type { Link, TunnelTopo, TunnelType } from '../model/types';
import { useStore } from '../store';
import { Field, ipHint, Seg } from './Fields';

const plural = (n: number) => `${n} tunnel${n === 1 ? '' : 's'}`;
const TypeOptions = () => <>{TUNNEL_TYPES.map((t) => <option key={t} value={t}>{TUNNELS[t].label}</option>)}</>;

/** The small form that joins the selected routers, firewalls and L3 switches with tunnels. */
export function TunnelMaker({ ids }: { ids: string[] }) {
  const s = useStore();
  const devs = s.diagram.devices.filter((x) => ids.includes(x.id) && canTunnel(x));
  const [type, setType] = useState<TunnelType>(() => (localStorage.getItem('patchbay-tunnel-type') as TunnelType) in TUNNELS ? (localStorage.getItem('patchbay-tunnel-type') as TunnelType) : 'ipsec');
  const [topo, setTopo] = useState<TunnelTopo>(devs.length > 2 ? 'hub' : 'p2p');
  const [hub, setHub] = useState(() => guessHub(devs) ?? '');
  if (devs.length < 2) return null;
  const t = devs.length > 2 && topo === 'p2p' ? 'hub' : topo;
  const n = tunnelPairs(t, devs.map((x) => x.id), hub).length;
  return (
    <div className="maker">
      <span className="maker-head">Tunnels between {devs.length} devices</span>
      <Field label="Type"><select value={type} onChange={(e) => setType(e.target.value as TunnelType)}><TypeOptions /></select></Field>
      <Field label="Shape">
        {devs.length === 2 ? <div className="static-field">Point-to-point</div>
          : <Seg<TunnelTopo> label="Shape" value={t} onChange={setTopo} options={[['hub', TOPOS.hub], ['mesh', TOPOS.mesh]]} />}
      </Field>
      {t === 'hub' && <Field label="Hub"><select value={hub} onChange={(e) => setHub(e.target.value)}>{devs.map((x) => <option key={x.id} value={x.id}>{x.hostname || 'Unnamed'}</option>)}</select></Field>}
      <div className="maker-row">
        <button className="btn ghost" onClick={() => s.setTunnelMaker(false)}>Cancel</button>
        <button className="btn solid" data-tour="tunnel-create" onClick={() => { localStorage.setItem('patchbay-tunnel-type', type); s.createOverlay(devs.map((x) => x.id), type, t, hub); }}>Create {plural(n)}</button>
      </div>
    </div>
  );
}

/** Panel for a selected tunnel: this tunnel's own ends, then the overlay it belongs to. */
export function TunnelProps({ link }: { link: Link }) {
  const s = useStore();
  const d = s.diagram;
  const o = overlayOf(d, link);
  const A = d.devices.find((x) => x.id === link.a)!, B = d.devices.find((x) => x.id === link.b)!;
  const [sure, setSure] = useState(false);
  if (!o) return null;
  const P = PALETTES[s.theme];
  const set = (patch: Partial<Link>) => s.updateLink(link.id, patch);
  const all = overlayLinks(d, o.id), sites = overlaySites(d, o.id);
  const name = (id: string) => d.devices.find((x) => x.id === id)?.hostname || 'Unnamed';
  const clouds = d.devices.filter((x) => x.kind === 'cloud');
  const others = d.devices.filter((x) => canTunnel(x) && !sites.includes(x.id));
  const color = link.color ?? P.vlanShift(overlayColor(o));
  const ifInput = (key: 'aPort' | 'bPort') => (
    <input key={link.id + key + link[key]} defaultValue={link[key]} spellCheck={false} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={(e) => { const v = e.target.value.trim(); if (!v) e.target.value = link[key]; else if (v !== link[key]) set({ [key]: v }); }} />
  );
  const viaSelect = (site: string) => (
    <select value={o.via?.[site] ?? ''} onChange={(e) => { const via = { ...o.via }; if (e.target.value) via[site] = e.target.value; else delete via[site]; s.updateOverlay(o.id, { via }); }}>
      <option value="">Not set</option>
      {clouds.map((c) => <option key={c.id} value={c.id}>{c.hostname || 'Unnamed cloud'}</option>)}
    </select>
  );
  return (
    <>
      <div className="props-head">
        <span className="kicker">Tunnel · {TUNNELS[o.type].label}</span>
        <span className="title">{name(link.a)} → {name(link.b)}</span>
        <div className="swatches"><span style={{ background: color }} /></div>
      </div>
      <div className="grid2">
        <Field label={`${A.hostname} interface`}>{ifInput('aPort')}</Field>
        <Field label={`${B.hostname} interface`}>{ifInput('bPort')}</Field>
        <Field label={`${A.hostname} tunnel IP`} hint={ipHint(link.aIp)}><input value={link.aIp ?? ''} placeholder="172.16.0.1" onChange={(e) => set({ aIp: e.target.value.trim() })} /></Field>
        <Field label={`${B.hostname} tunnel IP`} hint={ipHint(link.bIp)}><input value={link.bIp ?? ''} placeholder="172.16.0.2" onChange={(e) => set({ bIp: e.target.value.trim() })} /></Field>
      </div>
      <Field label="Subnet" hint={ipHint(link.subnet)}><input value={link.subnet ?? ''} placeholder="172.16.0.0/30" onChange={(e) => set({ subnet: e.target.value.trim() })} /></Field>
      {clouds.length > 0 && (
        <>
          <div className="grid2">
            <Field label={`${A.hostname} rides on`}>{viaSelect(link.a)}</Field>
            <Field label={`${B.hostname} rides on`}>{viaSelect(link.b)}</Field>
          </div>
          <p className="muted small">The underlay: the ISP or carrier cloud under each end. It is ringed on the canvas while the tunnel is selected.</p>
        </>
      )}
      <Field label="Notes"><textarea rows={2} value={link.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>

      <div className="section">Overlay · {sites.length} sites</div>
      <Field label="Name"><input value={o.name} onChange={(e) => s.updateOverlay(o.id, { name: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="Type"><select value={o.type} onChange={(e) => s.updateOverlay(o.id, { type: e.target.value as TunnelType })}><TypeOptions /></select></Field>
        <Field label="Color">
          <div className="row">
            <input type="color" className="swatch" value={overlayColor(o)} onChange={(e) => s.updateOverlay(o.id, { color: e.target.value })} />
            {o.color && <button className="linkish" onClick={() => s.updateOverlay(o.id, { color: undefined })}>Reset</button>}
          </div>
        </Field>
      </div>
      {sites.length > 2 && (
        <>
          <Field label="Shape"><Seg<TunnelTopo> label="Shape" value={o.topo} onChange={(topo) => { if (topo !== o.topo) s.updateOverlay(o.id, { topo }); }} options={[['hub', TOPOS.hub], ['mesh', TOPOS.mesh]]} /></Field>
          {o.topo === 'hub' && <Field label="Hub"><select value={o.hub} onChange={(e) => s.updateOverlay(o.id, { hub: e.target.value })}>{sites.map((x) => <option key={x} value={x}>{name(x)}</option>)}</select></Field>}
        </>
      )}
      <div className="loom-list">
        {all.map((l) => (
          <button key={l.id} className={'loom-item' + (l.id === link.id ? ' on' : '')} onClick={() => s.select({ type: 'link', id: l.id })}>
            <span className="dot tube" style={{ borderColor: l.color ?? P.vlanShift(overlayColor(o)) }} />
            <span>{name(l.a)} → {name(l.b)}</span>
            <span className="muted mono">{l.aPort}</span>
          </button>
        ))}
      </div>
      {others.length > 0 && (
        <Field label="Add a site">
          <select value="" onChange={(e) => { if (e.target.value) s.addSites(o.id, [e.target.value]); }}>
            <option value="">Choose a device…</option>
            {others.map((x) => <option key={x.id} value={x.id}>{x.hostname || 'Unnamed'}</option>)}
          </select>
        </Field>
      )}
      {all.length > 1 && (
        <button className="btn ghost danger" onBlur={() => setSure(false)} onClick={() => (sure ? s.deleteOverlay(o.id) : setSure(true))}>{sure ? `Click again to delete all ${all.length}` : `Delete overlay (${plural(all.length)})`}</button>
      )}
    </>
  );
}
