import { create } from 'zustand';
import { emptyDiagram, makeLink, useStore } from '../store';
import { autosave, projectOf } from '../io/file';
import { KINDS } from '../model/catalog';
import type { Device, DeviceKind, Diagram, Link } from '../model/types';

/** State of the lesson when a step began, for steps that wait for something to change. */
export type Start = ReturnType<typeof useStore.getState>;
export interface Step {
  title: string;
  text: string;
  /** Shortcut shown on the card. */
  key?: string;
  /** CSS selectors of what to light up; several are lit as one box. */
  target?: (s: Start) => string[];
  /** The step moves on by itself once this is true. Without it the card has a Next button. */
  done?: (s: Start, was: Start) => boolean;
  /** Leave the rest of the screen bright (for steps that draw on the canvas or use a sheet). */
  clear?: boolean;
}
export interface Lesson { id: string; title: string; summary: string; page: () => Diagram; steps: Step[] }

const dev = (id: string, kind: DeviceKind, hostname: string, x: number, y: number, ip = ''): Device => {
  const { ports } = KINDS[kind];
  return { id, kind, hostname, x, y, ip, ...(ports ? { ports: { ...ports } } : {}) };
};
/** A practice page: these devices, with cables between the named pairs. */
function page(devices: Device[], cables: [string, string][] = []): Diagram {
  let d: Diagram = { ...emptyDiagram(), name: 'Tutorial' };
  d = { ...d, devices };
  for (const [a, b] of cables) { const l = makeLink(d, a, b); if (l) d = { ...d, links: [...d.links, l] }; }
  return d;
}

const attr = (name: string, id: string) => `[${name}="${id}"]`;
const byKind = (s: Start, kind: DeviceKind) => s.diagram.devices.find((x) => x.kind === kind);
const cable = (s: Start, a: DeviceKind, b: DeviceKind): Link | undefined => {
  const A = byKind(s, a)?.id, B = byKind(s, b)?.id;
  return s.diagram.links.find((l) => !l.tunnel && ((l.a === A && l.b === B) || (l.a === B && l.b === A)));
};
const devs = (s: Start, ...kinds: DeviceKind[]) => kinds.flatMap((k) => { const d = byKind(s, k); return d ? [`g${attr('data-dev', d.id)}`] : []; });
const tool = (t: string) => () => [attr('data-tour', `tool-${t}`)];
const picked = (s: Start) => (s.selection?.type === 'devices' ? s.selection.ids : []);

const SITE = () => page([
  dev('t-rtr', 'router', 'rtr-01', 440, 176, '10.0.0.1'), dev('t-sw', 'switch', 'sw-01', 440, 352, '10.0.0.2'), dev('t-pc', 'endpoint', 'pc-01', 440, 528),
]);
const WIRED = () => page(SITE().devices, [['t-rtr', 't-sw'], ['t-sw', 't-pc']]);
const WAN = () => page([
  dev('t-isp', 'cloud', 'isp', 440, 110, '203.0.113.1'), dev('t-r1', 'router', 'hq-rtr', 220, 308, '10.0.0.1'), dev('t-r2', 'router', 'br-rtr', 660, 308, '10.1.0.1'),
], [['t-isp', 't-r1'], ['t-isp', 't-r2']]);
const MESSY = () => page([
  dev('t-rtr', 'router', 'rtr-01', 660, 462, '10.0.0.1'), dev('t-sw', 'switch', 'sw-01', 352, 242, '10.0.0.2'), dev('t-pc', 'endpoint', 'pc-01', 198, 396),
], [['t-rtr', 't-sw'], ['t-sw', 't-pc']]);

export const LESSONS: Lesson[] = [
  {
    id: 'build', title: 'Build your first network', summary: 'Drop a router, a switch and a PC', page: () => page([]),
    steps: [
      { title: 'Open the device drawer', text: 'Everything you can place lives here.', key: 'D', target: tool('device'), done: (s) => s.libraryOpen },
      { title: 'Add a router', text: 'Click Router, or drag it onto the canvas.', target: () => [attr('data-tour', 'lib-router')], done: (s) => !!byKind(s, 'router') },
      { title: 'Add an L2 switch', text: 'Each click lands under the last one, the way you draw a network.', target: () => [attr('data-tour', 'lib-switch')], done: (s) => !!byKind(s, 'switch') },
      { title: 'Add a PC', text: 'Endpoint is the PC.', target: () => [attr('data-tour', 'lib-endpoint')], done: (s) => !!byKind(s, 'endpoint') },
    ],
  },
  {
    id: 'cable', title: 'Cable it up', summary: 'Link, pick a VLAN, open the faceplate, check Records', page: SITE,
    steps: [
      { title: 'Pick the link tool', text: 'It draws cables between devices.', key: 'C', target: tool('link'), done: (s) => s.tool === 'link' || !!cable(s, 'router', 'switch') },
      { title: 'Cable the router to the switch', text: 'Click the router, then the switch. Ports are picked for you.', target: (s) => devs(s, 'router', 'switch'), done: (s) => !!cable(s, 'router', 'switch') },
      { title: 'Cable the switch to the PC', text: 'Click the switch, then the PC. Press C first if the link tool is off.', key: 'C', target: (s) => devs(s, 'switch', 'endpoint'), done: (s) => !!cable(s, 'switch', 'endpoint') },
      { title: 'Put the PC in the Voice VLAN', text: 'With the PC cable selected, click 20 Voice in the panel. Press V and click the cable if you lost it.', target: (s) => (s.selection?.type === 'link' && s.selection.id === cable(s, 'switch', 'endpoint')?.id ? [attr('data-tour', 'vlans')] : [attr('data-link', cable(s, 'switch', 'endpoint')?.id ?? '')]), done: (s) => !!cable(s, 'switch', 'endpoint')?.vlans.includes(20) },
      { title: 'Open the faceplate', text: 'Double-click the switch. Press V first if the link tool is still on.', key: 'V', target: (s) => devs(s, 'switch'), done: (s) => !!s.faceplate },
      { title: 'Your ports are lit', text: 'Each used port shows its VLAN color. Close the faceplate when you are done.', key: 'Esc', clear: true, done: (s) => !s.faceplate },
      { title: 'Check your work in Records', text: 'Every VLAN, device and link you made is listed here, ready to export as CSV.', key: 'R', target: tool('table'), done: (s) => s.tableOpen },
    ],
  },
  {
    id: 'lens', title: 'Logical and Physical', summary: 'Read VLANs, IPs, ports and cables', page: WIRED,
    steps: [
      { title: 'Switch to Physical', text: 'Same diagram, seen as hardware.', key: 'P', target: () => [attr('data-tour', 'lens')], done: (s) => s.lens === 'physical' },
      { title: 'Ports and cables', text: 'The tags are port names and the color is the cable type.' },
      { title: 'Switch back to Logical', text: 'VLANs, routed links and IPs.', key: 'P', target: () => [attr('data-tour', 'lens')], done: (s) => s.lens === 'logical' },
    ],
  },
  {
    id: 'tunnel', title: 'Tunnel two routers', summary: 'An overlay across the internet', page: WAN,
    steps: [
      { title: 'Select both routers', text: 'Click one, then Shift + click the other.', target: () => [`g${attr('data-dev', 't-r1')}`, `g${attr('data-dev', 't-r2')}`], done: (s) => ['t-r1', 't-r2'].every((id) => picked(s).includes(id)) },
      { title: 'Start a tunnel', text: 'Press U, or use Create tunnels in the panel.', key: 'U', target: () => [attr('data-tour', 'tunnel-start')], done: (s) => s.tunnelMaker || !!s.diagram.overlays?.length },
      { title: 'Create it', text: 'Pick a type such as IPsec, then press Create.', target: () => [attr('data-tour', 'tunnel-create')], done: (s) => !!s.diagram.overlays?.length },
      { title: 'That tube is your tunnel', text: 'It rides over the cables and never uses a physical port.' },
    ],
  },
  {
    id: 'zones', title: 'Zones and Tidy', summary: 'Draw a closet and straighten the layout', page: MESSY,
    steps: [
      { title: 'Pick the zone tool', text: 'Zones are sites, buildings and closets.', key: 'Z', target: tool('zone'), done: (s) => s.tool === 'zone' || !!s.diagram.items?.some((x) => x.type === 'zone') },
      { title: 'Draw a closet', text: 'Drag a box around the switch and the PC.', clear: true, done: (s) => !!s.diagram.items?.some((x) => x.type === 'zone') },
      { title: 'Name it', text: 'Type a name such as IDF-1, then press Enter.', key: 'Enter', clear: true, done: (s) => !s.editing },
      { title: 'Tidy it up', text: 'Press Alt + Shift + F and watch the layout straighten.', key: 'Alt+Shift+F', clear: true, done: (s, was) => s.diagram.devices.some((d) => was.diagram.devices.some((o) => o.id === d.id && (o.x !== d.x || o.y !== d.y))) },
    ],
  },
  {
    id: 'present', title: 'Present it', summary: 'Full screen, laser and path trace', page: WIRED,
    steps: [
      { title: 'Start presenting', text: 'Full screen and read-only, so nothing can move by accident.', key: 'F5', target: () => [attr('data-tour', 'present')], done: (s) => s.presenting },
      { title: 'Grab the laser', text: 'Press L, then move the mouse. Press L again to swap red and green.', key: 'L', clear: true, done: () => !!document.querySelector('.present-layer.tool-laser') },
      { title: 'Trace a path', text: 'Press T, then click the router and the PC to light the route between them.', key: 'T', clear: true, done: () => /hop/.test(document.querySelector('.present-status')?.textContent ?? '') },
      { title: 'Leave the show', text: 'Press Esc until you are back on the canvas.', key: 'Esc', clear: true, done: (s) => !s.presenting },
    ],
  },
];

const WELCOMED = 'patchbay-welcomed', DONE = 'patchbay-lessons';
const store = typeof localStorage === 'undefined' ? null : localStorage;
const readDone = (): string[] => { try { return JSON.parse(store?.getItem(DONE) ?? '[]'); } catch { return []; } };

/** What the person had on screen before the first lesson; put back on the way out. */
let saved: Start | null = null;

interface Tour {
  view: 'off' | 'welcome' | 'list' | 'lesson';
  lesson: number;
  step: number;
  done: string[];
  /** A practice page is on screen: nothing may be autosaved or written to their file. */
  practising: boolean;
  welcome: () => void;
  menu: () => void;
  start: (lesson: number) => void;
  advance: () => void;
  close: () => void;
}

/** Put their own work back. */
function leavePractice() {
  if (!saved) return;
  if (useStore.getState().presenting) useStore.setState({ presenting: false });
  const { diagram, past, future, pages, pageId, viewport, dirty, selection, lens, tool, tableOpen, libraryOpen, propsCollapsed, projectOpen, expanded } = saved;
  useStore.setState({ diagram, past, future, pages, pageId, viewport, dirty, selection, lens, tool, tableOpen, libraryOpen, propsCollapsed, projectOpen, expanded, faceplate: null, tunnelMaker: false, editing: null, linkFrom: null, connectPick: null, highlightVlan: null });
  saved = null;
}

export const useTour = create<Tour>((set, get) => ({
  view: 'off', lesson: 0, step: 0, done: readDone(), practising: false,
  welcome: () => { if (!store?.getItem(WELCOMED)) set({ view: 'welcome' }); },
  menu: () => {
    store?.setItem(WELCOMED, '1');
    leavePractice();
    useStore.getState().setHelpOpen(false);
    set({ view: 'list', practising: false });
  },
  start: (lesson) => {
    store?.setItem(WELCOMED, '1');
    const s = useStore.getState();
    if (!saved) {
      saved = s;
      // The last edit may still be waiting for its autosave.
      autosave(s.project()).catch(() => undefined);
    }
    set({ view: 'lesson', lesson, step: 0, practising: true });
    s.setFaceplate(null); s.setTunnelMaker(false); s.setHelpOpen(false); s.setSearchOpen(false);
    s.loadProject(projectOf(LESSONS[lesson].page(), 'Practice'));
    useStore.setState({ lens: 'logical', tool: 'select', tableOpen: false, libraryOpen: false, propsCollapsed: false, projectOpen: false });
  },
  advance: () => {
    const { lesson, step, done } = get();
    const l = LESSONS[lesson];
    if (step >= l.steps.length) return;
    set({ step: step + 1 });
    if (step + 1 === l.steps.length && !done.includes(l.id)) {
      const next = [...done, l.id];
      store?.setItem(DONE, JSON.stringify(next));
      set({ done: next });
    }
  },
  close: () => {
    store?.setItem(WELCOMED, '1');
    leavePractice();
    set({ view: 'off', practising: false });
  },
}));
