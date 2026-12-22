import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CABLES, isVirtual, isWan, KINDS, SPEEDS, stackSize } from '../model/catalog';
import { farEnd, hasFaceplate, nearPort, plate, type Plate, type PlateBank, type PlatePort } from '../model/faceplate';
import { ICONS } from '../model/icons';
import { PALETTES } from '../model/theme';
import { mediaProblem } from '../model/media';
import { overlayColor, overlayOf, overlayTitle } from '../model/tunnels';
import type { Device, Diagram, Link, Theme } from '../model/types';
import { useStore } from '../store';
import { KEYS, tip } from '../ui/shortcuts';
import { canvasApi } from './Canvas';
import { Icon } from './Chrome';

type By = 'vlan' | 'cable';
/** The jacks are dark in both themes, so slate and black would vanish in them: these stand in. */
const STEEL = '#CBD5E1', WAN = '#9A9AA3', DAC = '#94A0B0';
const PLATE_W = 1246;

const MODE = { access: 'Access', trunk: 'Trunk', routed: 'Routed' };
const cableOf = (l: Link, devs: Map<string, Device>) => (isVirtual(l, devs) ? 'Virtual (vNIC)' : `${CABLES[l.cable].label} · ${SPEEDS[l.speed].label}`);

/** What a port is filled with. Several colors (a trunk) blend into one another. */
function portColors(l: Link, d: Diagram, devs: Map<string, Device>, by: By, theme: Theme): string[] {
  if (l.color) return [l.color];
  if (by === 'cable') return [isVirtual(l, devs) ? PALETTES.dark.virtual : l.cable === 'dac' ? DAC : PALETTES.dark.cable[l.cable]];
  if (isWan(l, devs)) return [WAN];
  if (l.mode === 'routed') return [STEEL];
  const cols = (l.mode === 'access' ? l.vlans.slice(0, 1) : l.vlans).map((v) => d.vlans.find((x) => x.id === v)?.color).filter(Boolean) as string[];
  return cols.length ? cols.map(PALETTES[theme].vlanShift) : [STEEL];
}
const blend = (c: string[]) => (c.length === 1 ? c[0] : `linear-gradient(90deg, ${c.join(', ')})`);

function vlanText(l: Link, d: Diagram, names = false): string {
  if (l.mode === 'routed') return l.subnet || 'Routed';
  const list = names && l.vlans.length === 1 ? `${l.vlans[0]} ${d.vlans.find((v) => v.id === l.vlans[0])?.name ?? ''}`.trim() : l.vlans.join(', ') || 'None';
  return list + (l.mode === 'access' && l.voiceVlan ? ` · voice ${l.voiceVlan}` : '');
}

const Con = () => <span className="fp-k"><i className="fp-con" />CONSOLE</span>;
const Usb = ({ n = '' }: { n?: string }) => <span className="fp-k"><i className="fp-usb" />USB{n}</span>;

/** Brand, model and the LED / USB / console block. All decoration. */
function Mgmt({ p }: { p: Plate }) {
  return (
    <div className="fp-mgmt" aria-hidden="true">
      <div className="fp-brand">PATCHBAY</div>
      <div className="fp-model" title={p.model}>{p.model}</div>
      {p.block === 'a' && <><div className="fp-leds"><span><u />PWR</span><span><u />SYS</span></div><div className="fp-io"><Usb /><Con /></div></>}
      {p.block === 'b' && <div className="fp-split"><div className="fp-stack"><Con /><Usb /></div><div className="fp-ledcol"><u /><u /><u className="off" /><u className="off" /></div></div>}
      {p.block === 'c' && <div className="fp-split"><div className="fp-stack"><Usb /><Usb n=" 2" /></div><div className="fp-stack"><Con /><span className="fp-k"><i className="fp-pin" />RESET</span></div></div>}
      {p.block === 'd' && <><div className="fp-bars"><u /><u /><u /><span>STATUS</span></div><div className="fp-box"><Con /><Usb /></div></>}
    </div>
  );
}

const Logo = () => (
  <div className="fp-wm" aria-hidden="true">
    <svg width="76" height="76" viewBox="0 0 1024 1024">
      <rect x="17.0" y="17.0" width="990" height="990" rx="215.0" fill="none" stroke="currentColor" strokeWidth="34"/><rect x="157" y="172" width="464" height="436" rx="106" fill="currentColor" fillOpacity=".34" stroke="currentColor" strokeWidth="16"/><rect x="438" y="304" width="475" height="541" rx="106" fill="currentColor" fillOpacity=".07" stroke="currentColor" strokeOpacity=".7" strokeWidth="16"/><path d="M512 512C416 450 379 366 283 304M512 512C416 574 379 658 283 720M512 512C608 450 645 366 741 304M512 512C608 574 645 658 741 720" fill="none" stroke="currentColor" strokeWidth="44" strokeLinecap="round"/><rect x="418" y="418" width="188" height="188" rx="64" fill="currentColor"/><circle cx="283" cy="304" r="88" fill="currentColor"/><circle cx="741" cy="304" r="88" fill="currentColor"/><circle cx="283" cy="720" r="88" fill="currentColor"/><circle cx="741" cy="720" r="88" fill="currentColor"/>
    </svg>
  </div>
);
const Art = () => (
  <div className="fp-art" aria-hidden="true">
    <svg width="190" height="80" viewBox="0 0 190 80" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M8 62C60 62 66 18 120 18H182" /><path d="M8 50C54 50 70 34 120 34H166" /><path d="M24 70C78 70 84 50 130 50H182" />
      <g fill="currentColor" stroke="none"><circle cx="8" cy="62" r="3" /><circle cx="182" cy="18" r="3" /><circle cx="8" cy="50" r="3" /><circle cx="166" cy="34" r="3" /><circle cx="24" cy="70" r="3" /><circle cx="182" cy="50" r="3" /></g>
    </svg>
  </div>
);
const Slot = ({ n }: { n: number }) => <div className="fp-slot"><u /><span>SLOT {n}</span><u /></div>;
const Ear = () => <div className="fp-ear" aria-hidden="true"><u /><u /></div>;

export function Faceplate() {
  const id = useStore((s) => s.faceplate);
  const dev = useStore((s) => s.diagram.devices.find((x) => x.id === s.faceplate));
  if (!id || !dev || !hasFaceplate(dev)) return null;
  return <Sheet key={id} dev={dev} />;
}

function Sheet({ dev }: { dev: Device }) {
  const d = useStore((s) => s.diagram);
  const theme = useStore((s) => s.theme);
  const selection = useStore((s) => s.selection);
  const st = useStore.getState;
  const [by, setBy] = useState<By>('vlan');
  const [hot, setHot] = useState<{ port: PlatePort; x: number; y: number; up: boolean } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const fit = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const devs = new Map(d.devices.map((x) => [x.id, x]));
  const cloud = dev.kind === 'cloud';
  const isSwitch = dev.kind === 'switch' || dev.kind === 'l3';
  const sel = selection?.type === 'link' ? selection.id : null;
  // A stack is one device with one plate per member.
  const members = stackSize(dev);
  const plates = Array.from({ length: members }, (_, i) => plate(d, dev, i + 1));
  const p = plates[0];
  const used = plates.reduce((n, x) => n + x.used, 0), total = plates.reduce((n, x) => n + x.total, 0);
  /** "Member 2 · Gi2/0/1–48" */
  const span = (x: Plate) => { const b = x.rows[0]?.[0]?.ports; return b ? ` · ${b[0].name}–${b[b.length - 1].name.split('/').pop()}` : ''; };
  const close = () => st().setFaceplate(null);
  const pickLink = (l?: Link) => { if (l) st().select({ type: 'link', id: l.id }); };
  const show = (l: Link) => { close(); canvasApi.revealLink(l.id); };
  const name = (x: string) => devs.get(x)?.hostname || '?';

  useEffect(() => { card.current?.focus(); }, []);
  // The plate is drawn at one size and scaled down to fit a narrower window.
  useLayoutEffect(() => {
    const el = fit.current;
    if (!el) return;
    const run = () => setZoom(Math.min(1.35, el.clientWidth / PLATE_W));
    run();
    const ro = new ResizeObserver(run);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Table rows: used ports in faceplate order, then ports the device no longer has, then its tunnels.
  const ports = plates.flatMap((x) => x.rows.flat().flatMap((b) => b.ports));
  const mine = d.links.filter((l) => l.a === dev.id || l.b === dev.id);
  const rows = [...ports.filter((x) => x.link).map((x) => x.link!), ...p.strays];
  const tunnels = mine.filter((l) => l.tunnel);

  // Legend: only what this device uses.
  const legend: { c: string; t: string }[] = [];
  const add = (c: string, t: string) => { if (!legend.some((x) => x.t === t)) legend.push({ c, t }); };
  if (!cloud) {
    const used = ports.filter((x) => x.link).map((x) => x.link!);
    if (by === 'cable') for (const l of used) l.color ? add('conic-gradient(#DC94A0, #DDB070, #9CC57E, #7FA6DB, #BC98D4, #DC94A0)', 'Custom') : add(portColors(l, d, devs, by, theme)[0], isVirtual(l, devs) ? 'Virtual (vNIC)' : CABLES[l.cable].label);
    else {
      const on = new Set(used.filter((l) => !l.color && l.mode !== 'routed').flatMap((l) => (l.mode === 'access' ? l.vlans.slice(0, 1) : l.vlans)));
      d.vlans.filter((v) => on.has(v.id)).forEach((v) => add(PALETTES[theme].vlanShift(v.color), `${v.id} ${v.name}`));
      if (used.some((l) => !l.color && l.mode === 'routed' && !isWan(l, devs))) add(STEEL, 'Routed');
      if (used.some((l) => !l.color && isWan(l, devs))) add(WAN, 'WAN');
      if (used.some((l) => l.color)) add('conic-gradient(#DC94A0, #DDB070, #9CC57E, #7FA6DB, #BC98D4, #DC94A0)', 'Custom');
    }
  }
  const voice = by === 'vlan' && ports.some((x) => x.link?.mode === 'access' && x.link.voiceVlan);

  const trunk = by === 'vlan' && ports.some((x) => x.link && portColors(x.link, d, devs, by, theme).length > 1);

  const jack = (b: PlateBank, x: PlatePort, below: boolean, top: boolean) => {
    const l = x.link;
    const colors = l && portColors(l, d, devs, by, theme);
    // Fiber or DAC drawn on a copper slot (an older file) shows as a cage, flagged, not as an RJ45 jack.
    const wrong = b.jack === 'rj' && !!l && !isVirtual(l, devs) && l.cable !== 'copper';
    const at = (e: { currentTarget: HTMLElement }) => { const r = e.currentTarget.querySelector('.fp-jack')!.getBoundingClientRect(); // Top row opens upward, so it never covers the port below it.
      setHot({ port: x, x: r.left + r.width / 2, y: top ? r.top - 18 * zoom : r.bottom + 18 * zoom, up: top }); };
    return (
      <button key={x.name} type="button" className={`fp-port fp-${wrong ? 'sfp wrong' : b.jack}${l ? ' used' : ''}${below ? ' below' : ''}${l && l.id === sel ? ' sel' : ''}`}
        aria-label={l ? `${x.name}, connected to ${name(farEnd(l, dev.id).id)} ${farEnd(l, dev.id).port}` : `${x.name}, free`} aria-pressed={!!l && l.id === sel} tabIndex={l ? 0 : -1}
        onPointerEnter={at} onFocus={at} onPointerLeave={() => setHot(null)} onBlur={() => setHot(null)}
        onClick={() => pickLink(l)} onDoubleClick={() => l && show(l)}>
        <span className="fp-num">{x.label}</span>
        <span className="fp-jack"><i style={colors ? { background: blend(colors) } : undefined} />{by === 'vlan' && l?.mode === 'access' && l.voiceVlan ? <b /> : null}</span>
      </button>
    );
  };
  const bank = (b: PlateBank) => {
    // Numbered down, then across: odd on top, even below, in blocks of twelve.
    const groups: PlatePort[][][] = [];
    b.ports.forEach((x, i) => {
      const g = Math.floor(i / 12), c = Math.floor((i % 12) / 2);
      ((groups[g] ??= [])[c] ??= []).push(x);
    });
    return (
      <div key={b.title} className={'fp-bank' + (b.named ? ' named' : '')}>
        <div className="fp-bank-t">{b.title}</div>
        <div className="fp-bank-p">{groups.map((g, i) => <div key={i} className="fp-grp">{g.map((c, j) => <div key={j} className="fp-col">{c.map((x, k) => jack(b, x, dev.kind === 'firewall' || k === 1, k === 0))}</div>)}</div>)}</div>
      </div>
    );
  };

  const row = (l: Link) => {
    const far = farEnd(l, dev.id), o = overlayOf(d, l);
    const colors = l.tunnel ? [l.color ?? PALETTES[theme].vlanShift(overlayColor(o))] : portColors(l, d, devs, by, theme);
    const gone = p.strays.includes(l);
    return (
      <tr key={l.id} className={l.id === sel ? 'on' : ''} tabIndex={0} onClick={() => pickLink(l)} onDoubleClick={() => show(l)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pickLink(l); } }}>
        <td><s className={l.tunnel ? 'tube' : ''} style={l.tunnel ? { borderColor: colors[0] } : { background: blend(colors) }} />{nearPort(l, dev.id)}{gone && <em className="fp-badge" title="This device's port count was lowered after the link was made.">not on this faceplate</em>}</td>
        <td>{name(far.id)}</td>
        <td>{far.port}</td>
        <td>{l.tunnel ? 'Tunnel' : MODE[l.mode]}</td>
        <td>{l.mode === 'routed' ? l.subnet || '–' : vlanText(l, d)}</td>
        <td>{o ? overlayTitle(o) : cableOf(l, devs)}</td>
      </tr>
    );
  };

  const hands = cloud ? mine.filter((l) => !l.tunnel).sort((a, b) => nearPort(a, dev.id).localeCompare(nearPort(b, dev.id), undefined, { numeric: true })) : [];
  const nextHand = (() => { const u = new Set(hands.map((l) => nearPort(l, dev.id))); for (let i = 1; ; i++) { const n = i === 1 ? 'Handoff' : `Handoff ${i}`; if (!u.has(n)) return n; } })();
  const facts = [['Provider', dev.circuit?.provider], ['Circuit ID', dev.circuit?.circuitId], ['Type', dev.circuit?.type], ['Bandwidth', dev.circuit?.bandwidth], ['Public IP block', dev.circuit?.publicIp], ['Support', dev.circuit?.support]].filter((x) => x[1]);
  const picked = mine.find((l) => l.id === sel);

  return (
    <div className="fp-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={card} className="fp-sheet" role="dialog" aria-modal="true" aria-label={`${dev.hostname || KINDS[dev.kind].label} ${cloud ? 'handoffs' : 'faceplate'}`} tabIndex={-1}>
        <header className="fp-head">
          <Icon svg={ICONS[dev.kind].svg} size={30} stroke={2.8} box={56} />
          <div className="fp-who">
            <small>{cloud ? `Handoffs · ${hands.length} in use` : `Faceplate · ${members > 1 ? `stack of ${members} · ` : ''}${used} of ${total} ports in use`}</small>
            <strong>{dev.hostname || 'Unnamed'}{dev.kind === 'l3' && <em className="fp-badge">Layer 3</em>}</strong>
            <small>{cloud ? KINDS.cloud.label : p.spec}</small>
          </div>
          {isSwitch && (
            <div className="seg" role="group" aria-label="Color ports by">
              <button className={by === 'vlan' ? 'on' : ''} aria-pressed={by === 'vlan'} onClick={() => setBy('vlan')}>VLAN</button>
              <button className={by === 'cable' ? 'on' : ''} aria-pressed={by === 'cable'} onClick={() => setBy('cable')}>Cable</button>
            </div>
          )}
          <button className="icon-btn" onClick={close} {...tip('Close', KEYS.escape)}><Icon svg='<path d="M6 6l12 12M18 6 6 18"/>' size={16} stroke={2} /></button>
        </header>
        {cloud ? (
          <div className="fp-scroll">
            {facts.length > 0 && <div className="fp-circuit">{facts.map(([k, v]) => <span key={k}><small>{k}</small>{v}</span>)}</div>}
            <div className="fp-hands">
              {hands.map((l) => {
                const far = farEnd(l, dev.id), c = l.color ?? PALETTES[theme].routed;
                return (
                  <button key={l.id} className={'fp-hand' + (l.id === sel ? ' on' : '')} aria-pressed={l.id === sel} onClick={() => pickLink(l)} onDoubleClick={() => show(l)}>
                    <s style={{ background: c }} /><strong>{nearPort(l, dev.id)}</strong><span className="fp-wire" style={{ background: `linear-gradient(90deg, ${c}, var(--accent))` }} /><b>{name(far.id)}</b><small>{[far.port, l.subnet].filter(Boolean).join(' · ')}</small>
                  </button>
                );
              })}
              <div className="fp-hand free"><s /><strong>{nextHand}</strong><span className="fp-wire" /><small>Free · a new one appears as you use it</small></div>
            </div>
          </div>
        ) : (
          <>
            <div className={members > 1 ? 'fp-members' : undefined}>
              <div ref={fit} className="fp-fit">
                {plates.map((pl, m) => (
                  <div key={m}>
                    {members > 1 && <div className="fp-member"><b>MEMBER {m + 1}</b>{span(pl).replace(' · ', '')}</div>}
                    <div className={'fp-rack' + (pl.slim ? ' slim' : '')} style={{ zoom }}>
                      <Ear />
                      <div className="fp-chassis">
                        <div className="fp-side"><Mgmt p={pl} />{pl.logo && <Logo />}</div>
                        <div className="fp-ports">
                          {pl.rows.map((r, i) => <div key={i} className="fp-row">{r.map(bank)}</div>)}
                          {!pl.total && <span className="fp-none">No ports set. Add some in the device panel.</span>}
                        </div>
                        <div className="fp-side r">{pl.art && <Art />}{isSwitch ? <div className="fp-vent" aria-hidden="true" /> : <div className="fp-slots" aria-hidden="true"><Slot n={1} /><Slot n={2} /></div>}</div>
                      </div>
                      <Ear />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="fp-legend">
              {legend.map((x) => <span key={x.t}><s style={{ background: x.c }} />{x.t}</span>)}
              {trunk && <span><s className="blend" />Blended colors = trunk</span>}
              {voice && <span><s className="dot" />White dot = voice VLAN</span>}
              {used < total && <span><s className="free-sq" />Free</span>}
            </div>
            <div className="fp-scroll">
              {rows.length + tunnels.length ? (
                <table className="fp-table">
                  <thead><tr><th>Port</th><th>Connected to</th><th>Far port</th><th>Mode</th><th>{isSwitch ? 'VLANs' : 'VLANs / subnet'}</th><th>Cable</th></tr></thead>
                  <tbody>{rows.map(row)}{tunnels.map(row)}</tbody>
                </table>
              ) : <p className="muted small">Nothing is plugged in yet. Draw a link to this device and its port lights up here.</p>}
            </div>
          </>
        )}
        {(rows.length > 0 || hands.length > 0 || tunnels.length > 0) && (
          <footer className="fp-foot">
            <span className="muted small">{picked ? `${nearPort(picked, dev.id)} to ${name(farEnd(picked, dev.id).id)} is selected.` : `Click a ${cloud ? 'handoff' : 'port or row'} to select its link.`}</span>
            <button className="btn ghost" disabled={!picked} onClick={() => picked && show(picked)}>Show on canvas</button>
          </footer>
        )}
      </div>
      {hot && (
        <div className={'fp-tip' + (hot.up ? ' up' : '')} role="tooltip" style={{ left: Math.max(130, Math.min(window.innerWidth - 130, hot.x)), top: hot.y }}>
          <strong>{hot.port.name}{hot.port.link && ` → ${name(farEnd(hot.port.link, dev.id).id)}`}</strong>
          <span>{hot.port.link ? `${vlanText(hot.port.link, d, true)} · ${cableOf(hot.port.link, devs)}` : 'Free'}</span>
          {hot.port.link && mediaProblem(hot.port.link, devs).cable && <span>{mediaProblem(hot.port.link, devs).cable}</span>}
        </div>
      )}
    </div>
  );
}
