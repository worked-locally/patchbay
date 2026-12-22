import { linkRoute } from '../geometry/cable';
import { CABLES, EMPTY_CIRCUIT, END_USER, freePorts, isSwitchKind, KINDS, MAX_STACK, stackSize, uplinkKey, UPLINKS, withUplink, PORT_OPTIONS, PORT_PRESETS, SPEEDS, VLAN_PALETTE, isVirtual, isWan } from '../model/catalog';
import { ICONS } from '../model/icons';
import { CANVAS_PRESETS, PALETTES, PATTERN_PRESETS } from '../model/theme';
import type { Connector, Item, NoteSize, ShapeFill, ShapeKind } from '../model/types';
import type { Background, Bundle, CableStyle, CableType, Circuit, Device, Link, LinkMode, PortConfig, RouteStyle, Speed } from '../model/types';
import { labelBoxes, linkColors } from '../geometry/layout';
import { effectiveBundles, loomsTouching } from '../geometry/bundles';
import { canTunnel, overlayColor, overlaySites } from '../model/tunnels';
import { hasFaceplate } from '../model/faceplate';
import { Field, ipHint, Seg } from './Fields';
import { TunnelMaker, TunnelProps } from './Tunnels';
import { KEYS, Kbd, tip } from '../ui/shortcuts';
import { nextVlanId, VlanIdInput } from './VlanFields';
import { allowedCables, allowedSpeeds, mediaProblem } from '../model/media';
import { selItems, useStore, wiredSet } from '../store';
import { useMemo, useState } from 'react';
import { connect } from '../ui/connect';
import { tidyUp } from '../ui/tidy';
import { biggerSheet, drawingBounds, fitPaper, MAX_SCALE, MIN_SCALE, PAPERS, READABLE, rescale, reshape, type Orient, type PaperSize } from '../model/paper';
import { childZones, contrastOn, inLockedZone, lockedSet, INK_COLORS, NOTE_BG, SHAPE_LABELS, ZONE_COLORS, zoneContents, zonePath } from '../model/items';

function Action({ label, k, onClick, danger, disabled }: { label: string; k?: string; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button className={'btn ghost action' + (danger ? ' danger' : '')} onClick={onClick} disabled={disabled}>
      <span>{label}</span>{k && <Kbd k={k} />}
    </button>
  );
}

function DeviceProps({ dev }: { dev: Device }) {
  const update = useStore((s) => s.updateDevice);
  const info = KINDS[dev.kind];
  const zone = useStore((s) => zonePath(s.diagram, dev));
  const set = (patch: Partial<Device>) => update(dev.id, patch);
  const setPorts = (patch: Partial<PortConfig>) => set({ ports: { ...(dev.ports ?? { copper: 0, sfp: 0, sfpPlus: 0, qsfp: 0 }), ...patch } });
  const setCircuit = (patch: Partial<Circuit>) => set({ circuit: { ...(dev.circuit ?? EMPTY_CIRCUIT), ...patch } });
  return (
    <>
      <div className="props-head"><span className="kicker">{info.label}{dev.locked ? ' · Locked' : ''}{dev.groupId ? ' · In a group' : ''}</span><span className="title">{dev.hostname || 'Unnamed'}</span></div>
      <Field label="Hostname" hint={dev.hostname ? undefined : 'Required'}>
        <input value={dev.hostname} onChange={(e) => set({ hostname: e.target.value })} spellCheck={false} />
      </Field>
      <Field label={dev.kind === 'cloud' ? 'Circuit or gateway IP' : info.ipOptional ? 'IP address (optional)' : 'Management IP'} hint={ipHint(dev.ip, !info.ipOptional)}>
        <input value={dev.ip} placeholder={info.ipOptional ? 'DHCP' : '10.0.99.1'} onChange={(e) => set({ ip: e.target.value.trim() })} spellCheck={false} />
      </Field>
      {dev.kind === 'cloud' && (
        <>
          <div className="section">Circuit</div>
          {([['provider', 'Provider'], ['circuitId', 'Circuit ID'], ['type', 'Type (fiber, broadband, LTE)'], ['bandwidth', 'Bandwidth down / up'], ['publicIp', 'Public IP block'], ['handoff', 'Handoff'], ['support', 'Support phone']] as [keyof Circuit, string][]).map(([k, label]) => (
            <Field key={k} label={label}><input value={dev.circuit?.[k] ?? ''} onChange={(e) => setCircuit({ [k]: e.target.value })} /></Field>
          ))}
        </>
      )}
      {info.ports && (
        <>
          <div className="section">Ports</div>
          <div className={isSwitchKind(dev.kind) ? 'grid2' : undefined}>
            <Field label="Preset">
              <select value="" onChange={(e) => { const p = PORT_PRESETS[Number(e.target.value)]; if (p) set({ ports: { ...p.ports } }); }}>
                <option value="">{isSwitchKind(dev.kind) ? 'Choose…' : 'Choose a preset…'}</option>
                {PORT_PRESETS.map((p, i) => <option key={i} value={i}>{p.label}</option>)}
              </select>
            </Field>
            {isSwitchKind(dev.kind) && (
              <Field label="Stack">
                <select value={stackSize(dev)} onChange={(e) => set({ stack: Number(e.target.value) > 1 ? Number(e.target.value) : undefined, ports: dev.ports ?? { ...info.ports! } })}>
                  <option value={1}>None</option>
                  {Array.from({ length: MAX_STACK - 1 }, (_, i) => <option key={i} value={i + 2}>{i + 2} switches</option>)}
                </select>
              </Field>
            )}
          </div>
          <div className="grid2">
            {(['copper', 'sfp', 'sfpPlus', 'qsfp'] as ('copper' | 'sfp' | 'sfpPlus' | 'qsfp')[])
              // An L2 switch takes its uplinks from one module; fiber access ports only when it has no copper.
              .filter((k) => dev.kind !== 'switch' || k === 'copper' || (k !== 'qsfp' && !dev.ports?.copper))
              .map((k) => (
              <Field key={k} label={{ copper: 'Copper 1G', sfp: 'SFP 1G', sfpPlus: 'SFP+ 10G', qsfp: 'QSFP 40/100G' }[k]}>
                <select value={dev.ports?.[k] ?? 0} onChange={(e) => setPorts({ [k]: Number(e.target.value) })}>
                  {PORT_OPTIONS[k].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </Field>
            ))}
            {dev.kind === 'switch' && dev.ports && (
              <div style={{ gridColumn: '1 / -1' }}><Field label="Uplink module">
                <select value={uplinkKey(dev.ports)} onChange={(e) => set({ ports: withUplink(dev.ports!, e.target.value) })}>
                  <option value="">None</option>
                  {uplinkKey(dev.ports) === 'custom' && <option value="custom" disabled>Custom (older file)</option>}
                  {Object.entries(UPLINKS).map(([key, u]) => <option key={key} value={key}>{u.label}</option>)}
                </select>
              </Field></div>
            )}
            {dev.kind === 'l3' && (!!dev.ports?.module || (!dev.ports?.copper && !!dev.ports?.sfpPlus)) && (
              <Field label="Uplink module SFP+">
                <select value={dev.ports?.module ?? 0} onChange={(e) => setPorts({ module: Number(e.target.value) })}>
                  {PORT_OPTIONS.module.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </Field>
            )}
          </div>
        </>
      )}
      <div className="section">Details</div>
      <Field label="Model"><input value={dev.model ?? ''} onChange={(e) => set({ model: e.target.value })} /></Field>
      <Field label="Serial number"><input value={dev.serial ?? ''} onChange={(e) => set({ serial: e.target.value })} /></Field>
      <Field label="Location" hint={!dev.location && zone ? 'From the zone it sits in. Type to override.' : undefined}><input value={dev.location ?? ''} placeholder={zone} onChange={(e) => set({ location: e.target.value })} /></Field>
      <Field label="Notes"><textarea rows={3} value={dev.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      {dev.label && <button className="btn ghost" onClick={() => set({ label: undefined })}>Reset label position</button>}
    </>
  );
}

function LinkProps({ link }: { link: Link }) {
  const s = useStore();
  const d = s.diagram;
  const devs = new Map(d.devices.map((x) => [x.id, x]));
  const A = devs.get(link.a)!, B = devs.get(link.b)!;
  const set = (patch: Partial<Link>) => s.updateLink(link.id, patch);
  const wan = isWan(link, devs);
  const cols = linkColors(link, devs, d, s.lens, PALETTES[s.theme]);
  const portSelect = (dev: Device, value: string, key: 'aPort' | 'bPort') => (
    <select value={value} onChange={(e) => set({ [key]: e.target.value })}>
      {[value, ...freePorts(dev, d.links, link.id, dev === A ? B : A).filter((p) => p !== value)].map((p) => <option key={p}>{p}</option>)}
    </select>
  );
  const toggleVlan = (id: number) => {
    if (link.mode === 'access') return set({ vlans: [id] });
    const has = link.vlans.includes(id);
    set({ vlans: has ? link.vlans.filter((v) => v !== id) : [...link.vlans, id].sort((x, y) => x - y) });
  };
  return (
    <>
      <div className="props-head">
        <span className="kicker">Link · {SPEEDS[link.speed].label} {wan ? 'WAN' : link.mode}</span>
        <span className="title">{A.hostname} → {B.hostname}</span>
        <div className="swatches">{cols.map((c, i) => <span key={i} style={{ background: c }} />)}</div>
      </div>
      <Field label={link.route ? 'Route · Custom' : 'Route · follows project'}>
        <Seg<RouteStyle> label="Route style" value={linkRoute(d.cableStyle, link, A.kind, B.kind)}
          // Picking what the project would draw anyway drops the override.
          onChange={(route) => set({ route: route === linkRoute(d.cableStyle, {}, A.kind, B.kind) ? undefined : route })}
          options={[['curved', 'Curved'], ['straight', 'Straight'], ['orth', 'Right-angle']]} />
        {link.route && <button className="linkish" onClick={() => set({ route: undefined })}>Use project style</button>}
      </Field>
      <div className="grid2">
        <Field label={`${A.hostname} port`}>{portSelect(A, link.aPort, 'aPort')}</Field>
        <Field label={`${B.hostname} port`}>{portSelect(B, link.bPort, 'bPort')}</Field>
      </div>
      <Field label="Mode">
        <Seg<LinkMode> label="Link mode" value={link.mode} onChange={(mode) => set({ mode, vlans: mode === 'access' ? link.vlans.slice(0, 1) : link.vlans })}
          options={[['access', 'Access'], ['trunk', 'Trunk'], ['routed', 'Routed (L3)']]} />
      </Field>
      {link.mode === 'routed' ? (
        <>
          <Field label="Subnet" hint={ipHint(link.subnet)}><input value={link.subnet ?? ''} placeholder="10.255.0.0/30" onChange={(e) => set({ subnet: e.target.value.trim() })} /></Field>
          <Field label={wan && A.kind === 'cloud' ? 'ISP gateway' : `${A.hostname} IP`} hint={ipHint(link.aIp)}>
            <input value={link.aIp ?? ''} placeholder="10.255.0.1" onChange={(e) => set({ aIp: e.target.value.trim() })} />
          </Field>
          <Field label={wan && B.kind === 'cloud' ? 'ISP gateway' : `${B.hostname} IP`} hint={ipHint(link.bIp)}>
            <input value={link.bIp ?? ''} placeholder="10.255.0.2" onChange={(e) => set({ bIp: e.target.value.trim() })} />
          </Field>
        </>
      ) : (
        <Field label={link.mode === 'access' ? 'VLAN' : 'VLANs'}>
          <div className="chips" data-tour="vlans">
            {d.vlans.map((v) => (
              <button key={v.id} className={'chip' + (link.vlans.includes(v.id) ? ' on' : '')} onClick={() => toggleVlan(v.id)}>
                <span className="dot" style={{ background: v.color }} />{v.id} {v.name}
              </button>
            ))}
          </div>
        </Field>
      )}
      {link.mode === 'access' && (
        <Field label="Voice VLAN" hint={undefined}>
          <select value={link.voiceVlan ?? ''} onChange={(e) => set({ voiceVlan: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">None</option>
            {d.vlans.map((v) => <option key={v.id} value={v.id}>{v.id} {v.name}</option>)}
          </select>
        </Field>
      )}
      <div className="grid2">
        <Field label="Cable" hint={mediaProblem(link, devs).cable}>
          {isVirtual(link, devs)
            ? <div className="static-field" title="A VM's link is a vNIC on the host's virtual switch: nothing to buy or patch.">Virtual (vNIC)</div>
            : <select value={link.cable} onChange={(e) => set({ cable: e.target.value as CableType })}>
              {(Object.keys(CABLES) as CableType[]).filter((k) => k === link.cable || allowedCables(link, devs).includes(k)).map((k) => <option key={k} value={k}>{CABLES[k].label}</option>)}
            </select>}
        </Field>
        <Field label="Speed" hint={mediaProblem(link, devs).speed}>
          <select value={link.speed} onChange={(e) => set({ speed: e.target.value as Speed })}>
            {(Object.keys(SPEEDS) as Speed[]).filter((k) => k === link.speed || allowedSpeeds(link, devs).includes(k)).map((k) => <option key={k} value={k}>{SPEEDS[k].label}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Custom color" hint={link.color ? 'Shown as Custom in the legend' : undefined}>
        <div className="row">
          <input type="color" className="swatch" value={link.color ?? cols[0] ?? '#888888'} onChange={(e) => set({ color: e.target.value })} />
          {link.color && <button className="btn ghost" onClick={() => set({ color: undefined })}>Use default</button>}
        </div>
      </Field>
      <Field label="Notes"><textarea rows={3} value={link.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
    </>
  );
}

/** This page: Canvas (infinite) or Paper (a sheet laid over the drawing). Print / PDF lives in Save > Export. */
function PageProps() {
  const s = useStore();
  const d = s.diagram;
  const p = d.paper;
  const name = s.pages.find((x) => x.id === s.pageId)?.name ?? 'Page';
  const paper = !!p?.on;
  const [pct, setPct] = useState<string | null>(null);
  const tight = !!p?.on && p.scale < READABLE;
  const bigger = useMemo(() => {
    if (!tight || !p) return null;
    const r = drawingBounds(d, labelBoxes(d, s.lens));
    return r ? biggerSheet(r, p.size) : null;
  }, [tight, p, d, s.lens]);
  return (
    <>
      <div className="section">Page · {name}</div>
      <Field label="Mode">
        <Seg label="Page mode" value={paper ? 'paper' : 'canvas'} options={[['canvas', 'Canvas'], ['paper', 'Paper']]} onChange={(v) => s.setPaperMode(v === 'paper')} />
      </Field>
      {!paper && <p className="muted small">Endless canvas. Switch to Paper to lay a sheet over your drawing; nothing moves.</p>}
      {paper && p && (
        <>
          <div className="grid2">
            <Field label="Paper">
              <select value={p.size} onChange={(e) => s.setPaper(reshape(p, e.target.value as PaperSize, p.orient))}>
                {(Object.keys(PAPERS) as PaperSize[]).map((k) => <option key={k} value={k}>{PAPERS[k].label}</option>)}
              </select>
            </Field>
            <Field label="Scale">
              <div className="pct-input">
                <input type="number" min={MIN_SCALE * 100} max={MAX_SCALE * 100} step={5} aria-label="Print scale in percent"
                  value={pct ?? Math.round(p.scale * 100)} onChange={(e) => setPct(e.target.value)}
                  onBlur={() => { if (pct !== null && Number(pct) > 0) s.setPaper(rescale(p, Number(pct) / 100)); setPct(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                <span>%</span>
              </div>
            </Field>
          </div>
          <Field label="Orientation">
            <Seg<Orient> label="Orientation" value={p.orient} options={[['portrait', 'Portrait'], ['landscape', 'Landscape']]} onChange={(o) => s.setPaper(reshape(p, p.size, o))} />
          </Field>
          <Action label="Fit to paper" onClick={() => s.setPaper(fitPaper(d, p.size, undefined, labelBoxes(d, s.lens)))} />
          <p className={'muted small' + (p.scale < READABLE ? ' warn-text' : '')}>
            {p.scale < READABLE
              ? `At ${Math.round(p.scale * 100)}% the names print small.${bigger ? ` ${PAPERS[bigger].label} fits it at a readable size.` : ' Try a bigger sheet, or split it across sheets in Print.'}`
              : 'The dashed line is the print area. Fit centers the sheet on your drawing and picks the turn that fits best.'}
          </p>
          {bigger && <Action label={`Use ${PAPERS[bigger].label}`} onClick={() => s.setPaper(fitPaper(d, bigger, undefined, labelBoxes(d, s.lens)))} />}
        </>
      )}
    </>
  );
}

function DiagramProps() {
  const s = useStore();
  const d = s.diagram;
  const auto = d.autoBundle ?? { on: false, at: 5 };
  const custom = d.links.filter((l) => l.route).length;
  return (
    <>
      <div className="props-head"><span className="kicker">Project</span>
        <input className="title-input" value={d.name} onChange={(e) => s.change((x) => ({ ...x, name: e.target.value }), true, 'name')} aria-label="Project name" />
      </div>
      <Field label="Background">
        <Seg<Background> label="Background" value={d.background} onChange={(background) => s.change((x) => ({ ...x, background }))}
          options={[['dots', 'Dots'], ['blueprint', 'Blueprint'], ['grid', 'Grid'], ['plain', 'Plain']]} />
      </Field>
      <Field label={`Grid size · ${d.gridSize}px`}>
        <input type="range" min={10} max={44} step={2} value={d.gridSize} onChange={(e) => s.change((x) => ({ ...x, gridSize: Number(e.target.value) }), false)} />
      </Field>
      <CanvasColorFields />
      <label className="switch">
        <input type="checkbox" checked={s.twinkle[s.theme]} onChange={(e) => s.setTwinkle(s.theme, e.target.checked)} />
        <span className="switch-track" aria-hidden="true" /> Background effects
      </label>
      <p className="muted small">{d.background === 'dots' ? 'Stars twinkle and the odd shooting star crosses the dots.' : d.background === 'grid' ? 'Signals run along the grid like a circuit board, with the odd spark.' : d.background === 'blueprint' ? 'A copier light sweeps the sheet and ghost drafting marks come and go.' : 'Pick Dots, Grid or Blueprint to see it.'} {s.theme === 'dark' ? 'Dark' : 'Light'} mode only; never in exports.</p>
      <div className="section">Layout</div>
      <Field label="Cable style">
        <Seg<CableStyle> label="Cable style" value={d.cableStyle ?? 'auto'} onChange={(cableStyle) => s.change((x) => ({ ...x, cableStyle }))}
          options={[['auto', 'Auto'], ['curved', 'Curved'], ['orth', 'Right-angle']]} />
      </Field>
      <p className="muted small">{(d.cableStyle ?? 'auto') === 'auto' ? 'Right-angle bus from each switch down to its devices; curves between the gear above.' : d.cableStyle === 'curved' ? 'Every cable curves.' : 'Every cable runs at right angles.'}{custom ? ` ${custom} cable${custom > 1 ? 's' : ''} use their own style (Custom).` : ''}</p>
      {custom > 0 && <Action label={`Reset ${custom} custom cable${custom > 1 ? 's' : ''}`} onClick={() => s.change((x) => ({ ...x, links: x.links.map(({ route: _r, ...l }) => l) }))} />}
      {s.pages.some((p) => (p.id === s.pageId ? d : p.diagram).overlays?.length) && (
        <label className="switch">
          <input type="checkbox" checked={d.tunnelIps !== false} onChange={(e) => s.change((x) => ({ ...x, tunnelIps: e.target.checked ? undefined : false }))} />
          <span className="switch-track" aria-hidden="true" /> Show tunnel IPs
        </label>
      )}
      <label className="switch">
        <input type="checkbox" checked={!!d.perfMode} onChange={(e) => s.change((x) => ({ ...x, perfMode: e.target.checked }), false)} />
        <span className="switch-track" aria-hidden="true" /> Performance mode
      </label>
      <p className="muted small">For big pages: flat cable colors, no background effects, and labels settle when you let go of a drag.</p>
      <Action label="Tidy page" k={KEYS.tidy} onClick={() => tidyUp()} />
      <p className="muted small">Re-stacks devices top-down by role. Locked devices stay put. One undo puts it back.</p>
      <PageProps />
      <div className="section">Looms</div>
      <div className="auto-row">
        <label className="switch">
          <input type="checkbox" checked={auto.on} onChange={(e) => s.change((x) => ({ ...x, autoBundle: { ...auto, on: e.target.checked } }))} />
          <span className="switch-track" aria-hidden="true" /> Auto-bundle
        </label>
        <label className={'auto-at' + (auto.on ? '' : ' off')}>
          at
          <input type="number" min={2} max={48} value={auto.at} disabled={!auto.on} aria-label="Links before auto-bundling"
            onChange={(e) => { const at = Math.max(2, Math.min(48, Number(e.target.value) || 2)); s.change((x) => ({ ...x, autoBundle: { ...auto, at } })); }} />
          links
        </label>
      </div>
      <p className="muted small">{auto.on ? `A device with ${auto.at} or more links leaving the same side bundles them into a loom.` : 'Off: bundle by hand. Select devices and press Bundle.'}</p>
      <div className="section">Preferences</div>
      <label className="switch">
        <input type="checkbox" checked={s.showKeys} onChange={(e) => s.setShowKeys(e.target.checked)} />
        <span className="switch-track" aria-hidden="true" /> Show shortcut keys
      </label>
      <p className="muted small">Pops up the keys you press near the bottom of the canvas. Applies to every project.</p>
    </>
  );
}

function AlignSeg({ value, onChange }: { value: 'left' | 'center' | 'right'; onChange: (v: 'left' | 'center' | 'right') => void }) {
  const lines: Record<string, string> = { left: 'M4 6h16M4 10h10M4 14h16M4 18h10', center: 'M4 6h16M7 10h10M4 14h16M7 18h10', right: 'M4 6h16M10 10h10M4 14h16M10 18h10' };
  return (
    <div className="seg seg-icons" role="group" aria-label="Text alignment">
      {(['left', 'center', 'right'] as const).map((a) => (
        <button key={a} className={value === a ? 'on' : ''} aria-pressed={value === a} onClick={() => onChange(a)} {...tip(`Align ${a}`)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={lines[a]} /></svg>
        </button>
      ))}
    </div>
  );
}

function Swatches({ value, presets, auto, onChange, label }: { value?: string; presets: string[]; auto?: string; onChange: (c?: string) => void; label: string }) {
  const custom = value && !presets.includes(value) ? value : undefined;
  return (
    <div className="swatch-row" role="radiogroup" aria-label={label}>
      {auto !== undefined && (
        <button className={'sw sw-auto' + (!value ? ' on' : '')} role="radio" aria-checked={!value} onClick={() => onChange(undefined)} {...tip('Theme default')}>
          <span style={{ background: auto }} />
        </button>
      )}
      {presets.map((c, i) => (
        <button key={c} className={'sw' + (value === c || (!value && auto === undefined && i === 0) ? ' on' : '')} role="radio" aria-checked={value === c}
          onClick={() => onChange(auto === undefined && i === 0 ? undefined : c)} {...tip(c.toUpperCase())}>
          <span style={{ background: c }} />
        </button>
      ))}
      <label className={'sw sw-custom' + (custom ? ' on' : '')} {...tip('Custom color')}>
        <input type="color" value={custom ?? value ?? presets[0]} onChange={(e) => onChange(e.target.value)} />
        <span style={{ background: custom ?? 'conic-gradient(#DC94A0, #DDB070, #9CC57E, #7FA6DB, #BC98D4, #DC94A0)' }} />
      </label>
    </div>
  );
}

function CanvasColorFields() {
  const s = useStore();
  const d = s.diagram;
  const own = d.canvasColors?.[s.theme] ?? {};
  const set = (patch: { bg?: string; pattern?: string }) =>
    s.change((x) => ({ ...x, canvasColors: { ...x.canvasColors, [s.theme]: { ...x.canvasColors?.[s.theme], ...patch } } }));
  const what = d.background === 'dots' ? 'Dot color' : 'Line color';
  return (
    <>
      <Field label={`Canvas color · ${s.theme} mode`}>
        <Swatches label="Canvas color" value={own.bg} presets={CANVAS_PRESETS[s.theme]} onChange={(bg) => set({ bg })} />
      </Field>
      {d.background !== 'plain' && (
        <Field label={what}>
          <Swatches label={what} value={own.pattern} presets={PATTERN_PRESETS[s.theme]} onChange={(pattern) => set({ pattern })} />
        </Field>
      )}
    </>
  );
}

function BundleProps({ b }: { b: Bundle }) {
  const s = useStore();
  const d = s.diagram;
  const devs = new Map(d.devices.map((x) => [x.id, x]));
  const hub = devs.get(b.hub);
  const auto = !(d.bundles ?? []).some((x) => x.id === b.id);
  const fanned = s.expanded.includes(b.id);
  return (
    <>
      <div className="props-head"><span className="kicker">{auto ? 'Automatic loom' : 'Loom'}</span><span className="title">{b.links.length} links from {hub?.hostname ?? 'device'}</span></div>
      <div className="loom-list">
        {b.links.map((id) => {
          const l = d.links.find((x) => x.id === id);
          if (!l) return null;
          const far = devs.get(l.a === b.hub ? l.b : l.a);
          const cols = linkColors(l, devs, d, s.lens, PALETTES[s.theme]);
          return (
            <button key={id} className="loom-item" onClick={() => s.select({ type: 'link', id })}>
              <span className="dot" style={{ background: cols.length > 1 ? `linear-gradient(135deg, ${cols.join(', ')})` : cols[0] }} />
              <span>{far?.hostname ?? '?'}</span>
              <span className="muted mono">{l.a === b.hub ? l.aPort : l.bPort}</span>
            </button>
          );
        })}
      </div>
      <p className="muted small">{s.lens === 'logical' ? 'Looms stay bundled in Logical. Switch to Physical to fan the cables out.' : fanned ? 'Fanned out. Click any of its cables to fold it back.' : 'Click the loom to fan the cables out.'}</p>
      {hasFaceplate(hub) && <Action label="Open faceplate" onClick={() => s.setFaceplate(b.hub)} />}
      {s.lens === 'physical' && <Action label={fanned ? 'Fold loom' : 'Fan out'} onClick={() => s.toggleExpanded(b.id)} />}
      <Action label="Unbundle" k={KEYS.bundle} onClick={() => s.unbundle(b.id)} />
      {auto && <p className="muted small">Automatic looms come from the Auto-bundle setting. Unbundling keeps these links out of it.</p>}
    </>
  );
}

const itemLabel = (it: Item) => (it.type === 'zone' ? 'Zone' : it.type === 'note' ? 'Text note' : SHAPE_LABELS[it.shape ?? 'rect']);

function ItemProps({ it }: { it: Item }) {
  const s = useStore();
  const set = (patch: Partial<Item>) => s.updateItem(it.id, patch);
  const P = PALETTES[s.theme];
  const label = itemLabel(it);
  const inside = it.type === 'zone' ? zoneContents(s.diagram, it.id) : null;
  return (
    <>
      <div className="props-head"><span className="kicker">{label}{it.locked ? ' · Locked' : ''}{it.groupId ? ' · In a group' : ''}</span><span className="title">{it.text?.split('\n')[0] || label}</span></div>
      {it.type === 'zone' && (
        <>
          <Field label="Name"><input value={it.text ?? ''} placeholder="HQ, Building 2, IDF-3…" onChange={(e) => set({ text: e.target.value })} /></Field>
          <Field label="Color"><Swatches label="Zone color" value={it.color} presets={ZONE_COLORS} onChange={(color) => set({ color })} /></Field>
          <p className="muted small">
            {inside!.devices.length ? `Holds ${inside!.devices.length} device${inside!.devices.length > 1 ? 's' : ''}${inside!.items.length ? ` and ${inside!.items.length} more item${inside!.items.length > 1 ? 's' : ''}` : ''}. ` : 'Empty. Drag devices into it. '}
            Moving the zone moves everything inside, and each device's Location fills in from the zone names.{it.collapsed ? ' Collapsed: only its name strip shows, and cables from outside end there.' : ''}
          </p>
        </>
      )}
      {it.type === 'shape' && (
        <>
          <Field label="Shape"><Seg label="Shape" value={it.shape ?? 'rect'} options={(Object.keys(SHAPE_LABELS) as ShapeKind[]).map((k) => [k, SHAPE_LABELS[k]])} onChange={(shape) => set({ shape })} /></Field>
          <Field label="Outline color"><Swatches label="Outline color" value={it.color} presets={INK_COLORS.slice(1)} auto={P.text} onChange={(color) => set({ color })} /></Field>
          <Field label="Fill"><Seg<ShapeFill> label="Fill" value={it.fill ?? 'none'} options={[['none', 'None'], ['tint', 'Tint'], ['solid', 'Solid']]} onChange={(fill) => set({ fill })} /></Field>
          <Field label="Line"><Seg label="Line" value={it.dash ? 'dash' : 'solid'} options={[['solid', 'Solid'], ['dash', 'Dashed']]} onChange={(v) => set({ dash: v === 'dash' || undefined })} /></Field>
          <Field label="Caption"><input value={it.text ?? ''} placeholder="Optional" onChange={(e) => set({ text: e.target.value })} /></Field>
        </>
      )}
      {it.type === 'note' && (
        <>
          <Field label="Text"><textarea rows={3} value={it.text ?? ''} onChange={(e) => set({ text: e.target.value })} /></Field>
          <Field label="Size"><Seg<NoteSize> label="Size" value={it.size ?? 'm'} options={[['s', 'S'], ['m', 'M'], ['l', 'L']]} onChange={(size) => set({ size })} /></Field>
          <Field label="Weight"><Seg label="Weight" value={it.bold ? 'bold' : 'regular'} options={[['regular', 'Regular'], ['bold', 'Bold']]} onChange={(v) => set({ bold: v === 'bold' || undefined })} /></Field>
          <Field label="Align"><AlignSeg value={it.align ?? 'left'} onChange={(a) => set({ align: a === 'left' ? undefined : a })} /></Field>
          <Field label="Text color"><Swatches label="Text color" value={it.color} presets={INK_COLORS.slice(1)} auto={it.bg === 'solid' ? contrastOn(it.bgColor || P.muted) : P.text} onChange={(color) => set({ color })} /></Field>
          <Field label="Background"><Seg label="Background" value={it.bg ?? 'none'} options={[['none', 'None'], ['tint', 'Tint'], ['solid', 'Solid']]} onChange={(v) => set({ bg: v === 'none' ? undefined : v })} /></Field>
          {it.bg && <Field label="Background color"><Swatches label="Background color" value={it.bgColor} presets={NOTE_BG} auto={P.muted} onChange={(bgColor) => set({ bgColor })} /></Field>}
        </>
      )}
    </>
  );
}

function ConnectorProps({ c }: { c: Connector }) {
  const s = useStore();
  const d = s.diagram;
  const set = (patch: Partial<Connector>) => s.updateConnector(c.id, patch);
  const name = (id: string) => {
    const dev = d.devices.find((x) => x.id === id);
    if (dev) return dev.hostname || KINDS[dev.kind].label;
    const it = d.items?.find((x) => x.id === id);
    return it ? it.text?.split('\n')[0] || itemLabel(it) : '?';
  };
  return (
    <>
      <div className="props-head"><span className="kicker">Connector</span><span className="title">{name(c.a)} → {name(c.b)}</span></div>
      <Field label="Label"><input value={c.label ?? ''} placeholder="Optional" onChange={(e) => set({ label: e.target.value || undefined })} /></Field>
      <Field label="Arrowheads"><Seg label="Arrowheads" value={c.heads ?? 'end'} options={[['end', 'One'], ['both', 'Both'], ['none', 'None']]} onChange={(v) => set({ heads: v === 'end' ? undefined : v })} /></Field>
      <Field label="Line"><Seg label="Line" value={c.dash ? 'dash' : 'solid'} options={[['solid', 'Solid'], ['dash', 'Dotted']]} onChange={(v) => set({ dash: v === 'dash' || undefined })} /></Field>
      <Field label="Color"><Swatches label="Color" value={c.color} presets={INK_COLORS.slice(1)} auto={PALETTES[s.theme].muted} onChange={(color) => set({ color })} /></Field>
      <Action label="Reverse direction" onClick={() => set({ a: c.b, b: c.a })} />
      <p className="muted small">An annotation arrow, not a cable: it has no ports or VLANs and stays out of Records.</p>
    </>
  );
}

function PropsCard({ onSay }: { onSay?: (t: string) => void }) {
  const s = useStore();
  const sel = s.selection;
  const ids = sel?.type === 'devices' ? sel.ids : [];
  const its = selItems(sel);
  const chosenItems = (s.diagram.items ?? []).filter((x) => its.includes(x.id));
  const item = !ids.length && chosenItems.length === 1 ? chosenItems[0] : undefined;
  const dev = ids.length === 1 && !its.length ? s.diagram.devices.find((x) => x.id === ids[0]) : undefined;
  const link = sel?.type === 'link' ? s.diagram.links.find((x) => x.id === sel.id) : undefined;
  const con = sel?.type === 'connector' ? s.diagram.connectors?.find((x) => x.id === sel.id) : undefined;
  const bundle = sel?.type === 'bundle' ? effectiveBundles(s.diagram).find((x) => x.id === sel.id) : undefined;
  const many = ids.length + chosenItems.length > 1;
  const chosen = s.diagram.devices.filter((x) => ids.includes(x.id));
  const things = [...chosen, ...chosenItems];
  const lk = lockedSet(s.diagram);
  const allLocked = things.length > 0 && things.every((x) => lk.has(x.id));
  const anyLocked = things.some((x) => lk.has(x.id));
  const groups = new Set(things.map((x) => x.groupId));
  const oneGroup = groups.size === 1 && !groups.has(undefined);
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const manyTitle = [ids.length ? plural(ids.length, 'device') : '', chosenItems.length ? plural(chosenItems.length, 'item') : ''].filter(Boolean).join(', ');
  const title = dev ? dev.hostname || KINDS[dev.kind].label : item ? item.text?.split('\n')[0] || itemLabel(item) : link ? (link.tunnel ? 'Tunnel' : 'Link') : con ? 'Connector' : bundle ? 'Loom' : many ? manyTitle : s.diagram.name;
  const kicker = dev ? KINDS[dev.kind].label : item ? itemLabel(item) : link ? (link.tunnel ? 'Tunnel' : 'Link') : con ? 'Connector' : bundle ? 'Loom' : many ? (oneGroup ? 'Group' : 'Selection') : 'Project';
  const stackable = chosenItems.some((x) => x.type !== 'zone');
  const devMany = ids.length > 1;
  const bundleIt = () => { if (s.bundleSelection() === 'none') onSay?.('Nothing to bundle. Select the end devices, or just their switch.'); };
  const inLoom = ids.length > 0 && loomsTouching(s.diagram, ids).length > 0;
  // Connect many: one network device in the selection is the hub; with none, the next click picks it.
  const gear = chosen.filter((x) => !END_USER.has(x.kind));
  const wired = wiredSet(s.diagram);
  const loose = chosen.filter((x) => END_USER.has(x.kind) && !wired.has(x.id)).length;
  const connectLabel = !many ? null : gear.length === 1 ? (loose ? `Connect ${loose} to ${gear[0].hostname}` : null) : gear.length === 0 ? 'Connect to…' : null;
  // Tunnels: two or more routers, firewalls or L3 switches can be joined; one or more can join an overlay on this page.
  const ends = chosen.filter(canTunnel);
  const locked = s.pageLocked();
  const joinable = locked || !ends.length ? [] : (s.diagram.overlays ?? []).map((o) => { const have = new Set(overlaySites(s.diagram, o.id)); return { o, ids: ends.filter((x) => !have.has(x.id)).map((x) => x.id) }; }).filter((x) => x.ids.length);
  const idle = !dev && !item && !link && !con && !bundle && !many;
  const fold = (folded: boolean) => (idle ? s.setProjectOpen(!folded) : s.setPropsCollapsed(folded));
  if (idle ? !s.projectOpen : s.propsCollapsed)
    return (
      <aside className="props props-mini panel" aria-label="Properties (collapsed)">
        <span className="kicker">{kicker}</span>
        <span className="mini-title">{title}</span>
        <button className="icon-btn" onClick={() => fold(false)} {...tip('Expand panel')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
      </aside>
    );
  return (
    <aside className="props panel" aria-label="Properties">
      <button className="icon-btn collapse" onClick={() => fold(true)} {...tip('Minimize panel')}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg>
      </button>
      {dev ? <fieldset className="frozen" disabled={inLockedZone(s.diagram, dev.id)}><DeviceProps key={dev.id} dev={dev} /></fieldset>
        : item ? <fieldset className="frozen" disabled={!!item.locked || inLockedZone(s.diagram, item.id)}><ItemProps key={item.id} it={item} />
          {(item.locked || inLockedZone(s.diagram, item.id)) && <p className="muted small">{item.type === 'zone' && item.locked ? 'Locked: this zone and everything inside it are frozen. Collapse and expand still work.' : 'Inside a locked zone: unlock the zone to change it.'}</p>}</fieldset> : link ? (link.tunnel ? <TunnelProps key={link.id} link={link} /> : <LinkProps key={link.id} link={link} />) : con ? <ConnectorProps key={con.id} c={con} /> : bundle ? <BundleProps key={bundle.id} b={bundle} /> : many ? (
        <>
          <div className="props-head"><span className="kicker">{kicker}{allLocked ? ' · Locked' : ''}</span><span className="title">{manyTitle}</span></div>
          <p className="muted small">{oneGroup ? 'Click any member to select the group, double-click to pick one device.' : 'Drag anything selected to move it all together. Shift+click adds or removes one.'}</p>
        </>
      ) : <ProjectTabs />}
      {(dev || many || item) && (
        <div className="actions">
          {dev && hasFaceplate(dev) && <Action label={dev.kind === 'cloud' ? 'Open handoffs' : 'Open faceplate'} k={KEYS.faceplate} onClick={() => s.setFaceplate(dev.id)} />}
          {ends.length > 1 && !locked && (s.tunnelMaker ? <TunnelMaker key={ends.map((x) => x.id).join()} ids={ids} /> : <div data-tour="tunnel-start"><Action label="Create tunnels…" k={KEYS.tunnel} onClick={() => s.setTunnelMaker(true)} /></div>)}
          {!s.tunnelMaker && joinable.slice(0, 3).map(({ o, ids: add }) => <Action key={o.id} label={`Add ${add.length === 1 ? '' : add.length + ' '}to ${o.name}`} onClick={() => { const n = s.addSites(o.id, add); onSay?.(`Added ${n} tunnel${n === 1 ? '' : 's'} to ${o.name}`); }} />)}
          {connectLabel && <Action label={connectLabel} k={KEYS.connect} onClick={() => connect()} />}
          {item && !lk.has(item.id) && <Action label={item.type === 'zone' ? 'Rename' : item.type === 'note' ? 'Edit text' : 'Edit caption'} k={KEYS.edit} onClick={() => { s.checkpoint(); s.setEditing(item.id); }} />}
          {item?.type === 'zone' && (() => {
            const kids = childZones(s.diagram.items ?? [], item);
            const folded = kids.length ? kids.every((k) => k.collapsed) : !!item.collapsed;
            return <Action label={kids.length ? (folded ? 'Expand zones inside' : 'Collapse zones inside') : folded ? 'Expand zone' : 'Collapse zone'} onClick={() => s.toggleZone(item.id)} />;
          })()}
          {devMany && <Action label="Tidy selection" k={KEYS.tidy} onClick={() => { if (!tidyUp()) onSay?.('Already tidy.'); }} />}
          {stackable && <Action label="Bring forward" k={KEYS.forward} onClick={() => s.restack(1)} />}
          {stackable && <Action label="Send backward" k={KEYS.backward} onClick={() => s.restack(-1)} />}
          {(devMany || (dev && KINDS[dev.kind].family === 'switch') || inLoom) && <Action label={inLoom ? 'Unbundle links' : 'Bundle links'} k={KEYS.bundle} onClick={bundleIt} />}
          {many && (oneGroup ? <Action label="Ungroup" k={KEYS.ungroup} onClick={s.ungroup} /> : <Action label="Group" k={KEYS.group} onClick={s.group} />)}
          {(dev?.groupId || item?.groupId) && <Action label="Ungroup" k={KEYS.ungroup} onClick={s.ungroup} />}
          <Action label={things.every((x) => x.locked) ? 'Unlock' : 'Lock'} k={KEYS.lock} onClick={s.toggleLock} />
          <Action label={many ? (oneGroup ? 'Duplicate group' : 'Duplicate selection') : 'Duplicate'} k={KEYS.duplicate} onClick={s.duplicateSelection} />
          <Action danger disabled={allLocked} label={allLocked ? 'Locked' : many ? `Delete ${things.filter((x) => !lk.has(x.id)).length}` : item ? `Delete ${itemLabel(item).toLowerCase()}` : 'Delete device'} k={allLocked ? undefined : KEYS.delete} onClick={s.deleteSelection} />
          {anyLocked && !allLocked && <p className="muted small">Locked things stay put and are skipped by Delete.</p>}
        </div>
      )}
      {con && <div className="actions"><Action danger label="Delete connector" k={KEYS.delete} onClick={s.deleteSelection} /></div>}
      {link && <div className="actions"><Action danger label={link.tunnel ? 'Delete tunnel' : 'Delete link'} k={KEYS.delete} onClick={s.deleteSelection} /></div>}
    </aside>
  );
}

export function Legend() {
  const s = useStore();
  const [open, setOpen] = useState(() => localStorage.getItem('patchbay-legend') !== 'collapsed');
  const toggle = () => { localStorage.setItem('patchbay-legend', open ? 'collapsed' : 'open'); setOpen(!open); };
  const P = PALETTES[s.theme];
  const d = s.diagram;
  const devs = new Map(d.devices.map((x) => [x.id, x]));
  const items: { c: string; t: string; tube?: boolean }[] = [];
  const cables = d.links.filter((l) => !l.tunnel);
  if (s.lens === 'logical') {
    const used = new Set(cables.filter((l) => !l.color && l.mode !== 'routed').flatMap((l) => (l.mode === 'access' && l.voiceVlan ? [...l.vlans, l.voiceVlan] : l.vlans)));
    d.vlans.filter((v) => used.has(v.id)).forEach((v) => items.push({ c: P.vlanShift(v.color), t: `${v.id} ${v.name}` }));
    if (cables.some((l) => !l.color && l.mode === 'routed' && !isWan(l, devs))) items.push({ c: P.routed, t: 'Routed (L3)' });
    if (cables.some((l) => !l.color && isWan(l, devs))) items.push({ c: P.wan, t: 'WAN' });
  } else {
    const used = new Set(cables.filter((l) => !l.color && !isVirtual(l, devs)).map((l) => l.cable));
    (Object.keys(CABLES) as CableType[]).filter((c) => used.has(c)).forEach((c) => items.push({ c: P.cable[c], t: CABLES[c].label }));
    if (cables.some((l) => !l.color && isVirtual(l, devs))) items.push({ c: P.virtual, t: 'Virtual (vNIC)' });
  }
  for (const o of d.overlays ?? []) items.push({ c: P.vlanShift(overlayColor(o)), t: o.name || 'Overlay', tube: true });
  if (d.links.some((l) => l.color)) items.push({ c: 'conic-gradient(#DC94A0, #DDB070, #9CC57E, #7FA6DB, #BC98D4, #DC94A0)', t: 'Custom' });
  if (!items.length) return null;
  const what = s.lens === 'logical' ? 'VLANs' : 'Cables';
  if (!open)
    return (
      <button className="legend-pill panel" onClick={toggle} {...tip(`Show legend (${what})`, undefined, 'top')}>
        <span className="kicker">Legend · {items.length}</span>
        <span className="dots">{items.slice(0, 8).map((it, i) => <span key={i} className="sq" style={{ background: it.c }} />)}</span>
      </button>
    );
  // Five rows per column, a new column every five items, up to four; past twenty it scrolls.
  const cols = Math.min(4, Math.ceil(items.length / 5));
  const rows = Math.ceil(items.length / cols);
  const scroll = items.length > 20;
  return (
    <div className="legend panel">
      <div className="legend-head">
        <span className="kicker">Legend · {what}</span>
        <button className="icon-btn" onClick={toggle} {...tip('Minimize legend', undefined, 'top')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg>
        </button>
      </div>
      <div className={'legend-grid' + (scroll ? ' scroll' : '')}
        style={{ gridTemplateColumns: `repeat(${cols}, auto)`, ...(scroll ? {} : { gridTemplateRows: `repeat(${rows}, auto)`, gridAutoFlow: 'column' }) }}>
        {items.map((it, i) => <span key={i} className="legend-item"><span className={'sq' + (it.tube ? ' tube' : '')} style={it.tube ? { borderColor: it.c } : { background: it.c }} />{it.t}</span>)}
      </div>
    </div>
  );
}

export const kindLabel = (k: Device['kind']) => ICONS[k].label;


/** The right-hand column: one card. With nothing selected it has two tabs, Project and VLANs. */
export function Properties(props: Parameters<typeof PropsCard>[0]) {
  return (
    <div className="side-col">
      <PropsCard {...props} />
    </div>
  );
}

type SideTab = 'project' | 'vlans';
const readTab = (): SideTab => (typeof localStorage !== 'undefined' && localStorage.getItem('patchbay-side-tab') === 'vlans' ? 'vlans' : 'project');

/** Project settings and the VLAN list share one card, one tab at a time (remembered). */
function ProjectTabs() {
  const n = useStore((s) => s.diagram.vlans.length);
  const [tab, setTabState] = useState<SideTab>(readTab);
  const setTab = (t: SideTab) => { localStorage.setItem('patchbay-side-tab', t); setTabState(t); };
  return (
    <>
      <div className="side-tabs seg" role="tablist" aria-label="Project panel">
        <button role="tab" aria-selected={tab === 'project'} className={tab === 'project' ? 'on' : ''} onClick={() => setTab('project')}>Project</button>
        <button role="tab" aria-selected={tab === 'vlans'} className={tab === 'vlans' ? 'on' : ''} onClick={() => setTab('vlans')}>VLANs · {n}</button>
      </div>
      {tab === 'project' ? <DiagramProps /> : <VlanList />}
    </>
  );
}

function VlanList() {
  const s = useStore();
  const d = s.diagram;
  const setVlan = (id: number, patch: Partial<(typeof d.vlans)[number]>) => s.updateVlans(d.vlans.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  const addVlan = () => s.updateVlans([...d.vlans, { id: nextVlanId(d.vlans.map((v) => v.id)), name: 'New VLAN', color: VLAN_PALETTE[d.vlans.length % VLAN_PALETTE.length] }]);
  return (
    <>
      <div className="props-head"><span className="kicker">Project-wide</span><span className="title">VLANs · {d.vlans.length}</span></div>
      {d.vlans.map((v) => (
        <div className="vlan-row" key={v.id}>
          <input type="color" className="swatch" value={v.color} onChange={(e) => setVlan(v.id, { color: e.target.value })} aria-label={`VLAN ${v.id} color`} />
          <VlanIdInput id={v.id} className="vid" />
          <input value={v.name} onChange={(e) => setVlan(v.id, { name: e.target.value })} aria-label="VLAN name" />
          <button className="icon-btn" onClick={() => s.updateVlans(d.vlans.filter((x) => x.id !== v.id))} {...tip(`Remove VLAN ${v.id}`)}>×</button>
        </div>
      ))}
      <p className="muted small">Subnets, gateways and notes live in Records ({KEYS.table}).</p>
      <div className="sticky-foot"><button className="btn ghost" onClick={addVlan}>Add VLAN</button></div>
    </>
  );
}
