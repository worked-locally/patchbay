import type { Paper } from './paper';
export type DeviceKind =
  | 'router' | 'l3' | 'switch' | 'firewall' | 'ap' | 'server' | 'hypervisor'
  | 'vmwin' | 'vmlinux' | 'vmwinsrv' | 'vmlinuxsrv' | 'cloud' | 'endpoint'
  | 'camera' | 'voicegw' | 'wlc' | 'phone' | 'printer';

export type LabelSlot = 'right' | 'top' | 'bottom' | 'left';

/** Where a device label sits: a magnetic slot, or a free offset from the icon center. */
export type LabelPlacement = { slot: LabelSlot } | { dx: number; dy: number };

export interface PortConfig {
  copper: number; // 1G RJ45
  sfp: number; // 1G SFP
  sfpPlus: number; // 10G SFP+
  qsfp: number; // 40/100G
  /** 10G SFP+ ports on a plug-in uplink module (all-fiber switches: 4 or 8). */
  module?: number;
  /** An L2 switch's one uplink module, by key (see UPLINKS). */
  uplink?: string;
}

export interface Circuit {
  provider: string;
  circuitId: string;
  type: string;
  bandwidth: string;
  publicIp: string;
  handoff: string;
  support: string;
}

export interface Device {
  id: string;
  kind: DeviceKind;
  x: number;
  y: number;
  hostname: string;
  ip: string;
  model?: string;
  serial?: string;
  location?: string;
  notes?: string;
  ports?: PortConfig;
  /** Switches only: how many identical members are stacked and managed as this one device (2 to 8). */
  stack?: number;
  circuit?: Circuit;
  label?: LabelPlacement;
  /** Devices sharing a group id move, select and duplicate as one. */
  groupId?: string;
  /** Locked devices can be selected but not moved or deleted. */
  locked?: boolean;
}

export type LinkMode = 'access' | 'trunk' | 'routed';
export type CableType = 'copper' | 'sm' | 'om12' | 'om34' | 'om5' | 'dac';
export type Speed = '1g' | '10g' | '25g' | '40g' | '100g';
export type RouteStyle = 'curved' | 'straight' | 'orth';
/** Project-wide cable style. Auto: right-angle bus runs from a switch down to its devices, curves above. */
export type CableStyle = 'auto' | 'curved' | 'orth';

export interface Link {
  id: string;
  a: string;
  b: string;
  aPort: string;
  bPort: string;
  mode: LinkMode;
  vlans: number[]; // access: one, trunk: several
  voiceVlan?: number; // access ports feeding an IP phone
  nativeVlan?: number;
  subnet?: string; // routed
  aIp?: string;
  bIp?: string;
  cable: CableType;
  speed: Speed;
  /** Per-link override (shown as "Custom"); unset follows the project's cable style. */
  route?: RouteStyle;
  label?: string;
  color?: string; // user override, shown as "Custom" in the legend
  notes?: string;
  /** Keeps this link out of automatic looms. */
  noBundle?: boolean;
  /** This link is a tunnel, not a cable: the id of the overlay it belongs to. Its ports are tunnel interfaces. */
  tunnel?: string;
}

/** An annotation arrow between notes, shapes and devices. Not a cable: no ports, VLANs or records. */
export interface Connector {
  id: string;
  /** Ids of a device, note or shape. The arrow points from a to b. */
  a: string;
  b: string;
  color?: string;
  dash?: boolean;
  /** Unset is one arrowhead, at b. */
  heads?: 'both' | 'none';
  label?: string;
}

export type TunnelType = 'gre' | 'ipsec' | 'dmvpn' | 'vxlan' | 'wireguard';
export type TunnelTopo = 'p2p' | 'hub' | 'mesh';

/** A set of tunnels that belong together. Its sites are whatever its tunnels connect. */
export interface Overlay {
  id: string;
  name: string;
  type: TunnelType;
  topo: TunnelTopo;
  /** Hub-and-spoke only. */
  hub?: string;
  /** Underlay: the carrier cloud each site's tunnels ride on (device id to cloud id). */
  via?: Record<string, string>;
  color?: string;
}

/** A cable loom: links that share one end (the hub) drawn as one trunk that splits near the far ends. */
export interface Bundle {
  id: string;
  hub: string;
  links: string[];
}

export interface AutoBundle {
  on: boolean;
  /** Bundle when a device has at least this many links leaving the same side. */
  at: number;
}

export interface Vlan {
  id: number;
  name: string;
  color: string;
  subnet?: string;
  gateway?: string;
  dhcp?: string;
  notes?: string;
}

export type ItemType = 'zone' | 'shape' | 'note';
export type ShapeKind = 'rect' | 'square' | 'circle' | 'triangle';
export type ShapeFill = 'none' | 'tint' | 'solid';
export type NoteSize = 's' | 'm' | 'l';

/**
 * A box on the canvas that is not a device: a zone (site, building, closet) that holds devices,
 * an annotation shape, or a text note. x and y are the top-left corner.
 */
export interface Item {
  id: string;
  type: ItemType;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Zone label, note text, or a shape's caption. */
  text?: string;
  /** Zone tint, shape outline, or note text color. Unset is the theme default. */
  color?: string;
  shape?: ShapeKind;
  fill?: ShapeFill;
  dash?: boolean;
  size?: NoteSize;
  bold?: boolean;
  groupId?: string;
  locked?: boolean;
  /** Zones only: folded down to the name strip. */
  collapsed?: boolean;
  /** Notes only: text alignment (left when unset). */
  align?: 'center' | 'right';
  /** Notes only: a box behind the text. */
  bg?: 'tint' | 'solid';
  /** Notes only: the background color (a neutral gray when unset). */
  bgColor?: string;
}

export type Background = 'dots' | 'blueprint' | 'plain' | 'grid';

export interface Diagram {
  version: 1;
  name: string;
  devices: Device[];
  links: Link[];
  vlans: Vlan[];
  background: Background;
  gridSize: number;
  bundles?: Bundle[];
  autoBundle?: AutoBundle;
  canvasColors?: CanvasColors;
  cableStyle?: CableStyle;
  /** Zones, shapes and text notes. */
  items?: Item[];
  /** Tunnel overlays on this page. */
  overlays?: Overlay[];
  /** Annotation arrows on this page. */
  connectors?: Connector[];
  /** Project-wide: false hides the tunnel IPs and subnets written on tubes. */
  tunnelIps?: boolean;
  /** Performance mode for big projects. Unset until the user has been asked. */
  perfMode?: boolean;
  /** This page's sheet of paper (Paper mode), kept while the page is in Canvas mode. */
  paper?: Paper;
}

/** Custom canvas and pattern colors, kept separately for light and dark mode. Unset means the theme default. */
export interface CanvasColors {
  light?: { bg?: string; pattern?: string };
  dark?: { bg?: string; pattern?: string };
}

export interface Viewport { x: number; y: number; zoom: number }

/** One page of a project as stored in a file. Name, VLANs and canvas settings are project-wide. */
export interface PageData {
  id: string;
  name: string;
  devices: Device[];
  links: Link[];
  bundles: Bundle[];
  items?: Item[];
  overlays?: Overlay[];
  connectors?: Connector[];
  /** Read-only page: nothing can be added, moved, linked or deleted. */
  locked?: boolean;
  /** Last pan and zoom on this page. */
  view?: Viewport;
  paper?: Paper;
}

export interface ProjectFile {
  version: 2;
  name: string;
  vlans: Vlan[];
  background: Background;
  gridSize: number;
  autoBundle: AutoBundle;
  canvasColors?: CanvasColors;
  cableStyle?: CableStyle;
  tunnelIps?: boolean;
  /** Performance mode for big projects. Unset until the user has been asked. */
  perfMode?: boolean;
  activePage?: string;
  pages: PageData[];
}

export type Lens = 'logical' | 'physical';
export type Theme = 'light' | 'dark';
export type Tool = 'select' | 'pan' | 'device' | 'link' | 'trace' | 'zone' | 'shape' | 'note';

export type Selection =
  /** Devices plus any zones, shapes and notes (items). Either list may be empty, not both. */
  | { type: 'devices'; ids: string[]; items?: string[] }
  | { type: 'link'; id: string }
  | { type: 'connector'; id: string }
  | { type: 'bundle'; id: string }
  | null;
