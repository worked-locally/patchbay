import { KEYS, type Action } from './shortcuts';

export interface Article {
  id: string;
  title: string;
  /** Extra words people might search for. */
  keywords: string;
  /** Paragraphs. {key:action} renders as that shortcut. */
  body: string[];
}

export const COMMON = ['Zones for sites, buildings and closets', 'Connect many devices at once', 'Tidy a messy layout', 'Bundle cables into a loom', 'Tunnels: GRE, IPsec, DMVPN, VXLAN, WireGuard', 'Faceplates', 'Group and lock devices', 'Present a diagram', 'Pages', 'IP phones and voice VLANs', 'Save, open and export', 'Keyboard shortcuts'];

export const ARTICLES: Article[] = [
  {
    id: 'tutorials', title: 'Tutorials', keywords: 'tutorial walkthrough guide learn lesson first time welcome start',
    body: [
      'Six short lessons you learn by doing: build a network, cable it, switch views, tunnel two routers, zones and Tidy, and present.',
      'Open them from the Tutorials button at the top of Help. Lessons run on a practice page; your own project is left as it was, and Exit brings it back.',
    ],
  },
  {
    id: 'devices', title: 'Add devices', keywords: 'library drawer palette drag drop router switch firewall ap server phone printer camera node icon',
    body: [
      'Open the device library with {key:device} or the + button on the left toolbar. Devices are grouped into Network, Compute and End devices. Drag one onto the canvas, or click it to drop it in the middle of the view; each click stacks the next one underneath. The library stays open so you can keep adding.',
      'Hostname is required for every device. The IP is required for network gear and optional for PCs, IP phones, printers and cameras, which show "DHCP" when it is blank.',
      'Switches, routers and firewalls have configurable ports (copper, SFP, SFP+, QSFP) in the properties panel, with presets. An L2 switch takes its uplinks from one Uplink module of up to 8 ports. A switch can also be a stack of 2 to 8 identical members (Stack, next to Preset): it stays one device with a ×N badge, ports are numbered by member (Gi2/0/5 is port 5 on member 2), and its faceplate shows one unit per member. Double-click one to see its faceplate.',
    ],
  },
  {
    id: 'links', title: 'Draw links', keywords: 'connect cable connector line port route curved straight right-angle vm virtual vnic vswitch dashed hypervisor console',
    body: [
      'Pick the link tool with {key:link}, click the first device, then the second. Each end takes the next free port; change it in the link panel. Click a note or shape instead and you get a connector arrow: see "Connectors".',
      'Ports per device: end devices top out at two (PCs, printers, cameras and desktop VMs have eth0 and eth1; an IP phone has SW and PC; an AP has eth0 and Console). Servers, hypervisors and server VMs have four NICs. A device with no free port says so instead of linking.',
      'A link to a VM is virtual: a vNIC on the host\'s virtual switch. It is drawn dashed in both lenses, the host end takes the next vSwitch port (vSwitch0/1, vSwitch0/2...) so a host never runs out, and in Physical it shows as Virtual (vNIC) instead of a cable type. Port tags show as usual.',
      'Links follow the project\'s Cable style (project panel, Layout): Right-angle (the default for new projects), Auto (right-angle bus from each switch down to its devices, curves between the gear above) or Curved.',
      'Port tags: Physical shows every port next to the device that owns it. In Logical, click a cable to see its two ports as a pair (the upper device\'s port on top). Tags never sit on top of each other.',
      'Pick a Route style on one link (Curved, Straight or Right-angle) to override it; the panel then says Custom, and "Use project style" puts it back. Links always attach to the middle of a device.',
      'Mode is Access, Trunk or Routed (L3). Routed is suggested automatically between routers, firewalls and L3 switches.',
    ],
  },
  {
    id: 'trace', title: 'Trace a cable', keywords: 'trace follow cable connector link ports interface labels which devices connected logical f',
    body: [
      'In the Logical view, pick the Trace tool in the left bar or press {key:trace}, then click a device or a cable. Clicking a device lights every cable on it; clicking a line that several cables share picks the one that ends next below your click. The devices light up, their port names sit on the line, and a card lists the ports, mode, VLANs and speed. A bundle lists every cable in it.',
      'Click empty canvas to see the whole drawing again. Tracing changes nothing: editing is off until you leave the tool with Esc or another tool.',
    ],
  },
  {
    id: 'connect', title: 'Connect many devices at once', keywords: 'connect all wire many bulk switch link end devices c fan ports',
    body: [
      'Select a pile of end devices together with their switch and press {key:connect} (or "Connect N to sw-01" in the panel). Every one is cabled to the switch in one step.',
      'Selected only the end devices? Press {key:connect} or "Connect to…", then click the switch. Dashed previews follow your cursor; Esc cancels.',
      'Each device takes the next free switch port, handed out left to right so cables do not cross. PCs chain behind phones first: each loose PC takes the nearest selected phone with a free PC port, and the rest go to the switch. Phones plug in on their SW port and get the voice VLAN. Devices that already have a cable are skipped. If the switch runs out of ports it connects what fits and tells you. One undo puts it all back.',
      'With nothing or one device selected, {key:link} is the plain link tool.',
    ],
  },
  {
    id: 'tidy', title: 'Tidy a messy layout', keywords: 'tidy arrange auto layout format clean organize tree topology neat straighten alt+shift+f',
    body: [
      'Press {key:tidy} or Tidy in the panel. Devices re-stack by role: ISP and routers at the top, then firewalls, core, access switches, and end devices in rows under their switch, grouped by kind, with each PC under its phone. A redundant pair with no cable between them (two spines, two cores) shares the top row, spread over the devices below.',
      'With several devices selected it tidies just those, gathered under the switch they hang off (which stays put); with nothing selected it tidies the whole page.',
      'On a WAN page, the head-end router (one whose only cables go to a carrier cloud that also reaches other routers, like the HQ end of an MPLS) sits on top, the cloud under it, and the branches below.',
      'On a page with zones, Tidy works zone by zone: each zone\'s devices get their own tree, zones inside it are solid boxes stacked in rows by role and lined up under their uplinks, so zones never overlap and nothing lands on a name strip. A redundant pair cabled together (fw-01/fw-02) sits side by side. A shape drawn around devices re-wraps them; other shapes and notes move to the right of their zone. One locked zone or device stays put and the rest lays out around it.',
      'Under each switch, devices line up in switch-port order left to right (Gi1/0/1 first), like the patch panel, with each PC under its phone. Past 16 they wrap to a second row.',
      'Locked devices stay put and everything else arranges around them, so lock the switch you like first. One undo puts the old layout back.',
      'With the Auto cable style, cables from a switch down to its devices run as a bus: they leave the middle of the switch, share one line and drop into each device. In Physical, port names sit on each drop just above the device.',
    ],
  },
  {
    id: 'media', title: 'Cables and ports', keywords: 'fiber copper rj45 sfp qsfp dac speed cable type port allowed',
    body: [
      'On switches, routers, firewalls and other gear with a port config, the port decides the cable: an RJ45 port takes copper only; SFP, SFP+ and QSFP ports take fiber, DAC or copper (with an RJ45 module). Speed stops at what the slower port can do.',
      'To run fiber, pick an SFP port first, or set the device to an all-fiber preset. Server NICs and carrier handoffs are not restricted. Older files keep what they had, with a warning.',
    ],
  },
  {
    id: 'big', title: 'Big pages', keywords: 'performance mode slow lag speed large hundreds stress gradients effects',
    body: [
      'Past 150 devices on a page, Patchbay offers performance mode once per project. Turn it on or off any time with the switch in the Project panel; the choice is saved in the file.',
      'It draws each cable in one flat color (a trunk shows its first VLAN), turns off background effects, the edge fade, the brush stroke on the tools and the halo behind labels, and leaves labels where they are until you let go of a drag. Exports and printouts made while it is on look the same way.',
    ],
  },
  {
    id: 'present', title: 'Present a diagram', keywords: 'presentation present slideshow full screen laser pointer red green toolbar highlighter marker spotlight trace path zoom meeting review f5',
    body: [
      'Press {key:present} or {key:presentAlt}, or the Present button beside Logical | Physical. The diagram goes full screen and read-only. Each page is a slide, framed on its sheet of paper if Paper mode is on, otherwise on the drawing.',
      'Arrow keys, PgUp/PgDn (most clickers) and Space move between pages. {key:lens} switches Logical and Physical mid-talk.',
      'Scroll to zoom at the pointer, drag to pan, double-click inside a zone to fly into it. 0 frames the page again.',
      'The toolbar waits off the left edge: move the pointer near that edge to bring it in. It shows for a moment when you start.',
      'Pointer ({key:pan}): the tool you start with. Drag to move around, click a device or cable to spotlight it, double-click inside a zone to fly into it.',
      'Laser (L): a dot with a short tail, red or green. Pick the color under the Laser button, or press L again to swap; it is remembered. Click a device to spotlight it with its cables, or click a cable to see its ports; click empty space to clear.',
      'Highlight (H): draw on the diagram. The mark holds for 4 seconds, then fades over 2.',
      'Trace (T): click two devices and every shortest cabled route between them lights up. It counts cables only (no tunnels, no routing table), and never passes through a server or PC.',
      'Esc backs out one step at a time: the spotlight, then the zoom, then the presentation. Leaving puts you back on the page and view you started from. In Chrome and Edge, holding Esc leaves full screen at once.',
    ],
  },
  {
    id: 'lens', title: 'Logical and Physical views', keywords: 'lens view vlan cable fiber colors ports tags',
    body: [
      'Switch with {key:lens} or the toggle in the middle of the top bar. Logical colors links by VLAN (trunks blend their VLANs), routed links slate and WAN links gray. Physical colors by cable jacket and shows port names on every link.',
      'Single-mode fiber is yellow, OM1/OM2 orange, OM3/OM4 aqua, OM5 lime. Line weight follows link speed.',
    ],
  },
  {
    id: 'zones', title: 'Zones for sites, buildings and closets', keywords: 'zone site building closet idf mdf room area container region box group location collapse expand fold accordion',
    body: [
      'Press {key:zone} (or the dashed box on the left toolbar) and drag a box around some devices. Click without dragging to drop a default-size zone. Type its name straight away; Enter or a click elsewhere finishes.',
      'Grab a zone by its name strip or its edge. Moving it moves every device whose center sits inside, plus any zones, shapes and notes that fit inside it, so a closet nested in a building rides along with it. The inside of a zone stays free, so you can still drag a selection box there.',
      'Select a zone to see eight handles: pull any side or corner to resize. Pick a tint in the panel. Double-click the name strip, or press {key:edit}, to rename it.',
      'Collapse: the corner tab at the right end of a name strip folds the zone down to its strip ("BLDG 1 · 2 devices"). Its devices hide and cables from outside end at the strip. On a zone that holds other zones (HQ with its buildings), the button folds or unfolds all of them at once; they stack up and HQ shrinks to fit, while gear sitting directly in HQ stays visible. Nothing really moves: expanding puts everything back. Collapsed zones stay collapsed in the file and in exports.',
      'Tidy lays a zoned page out zone by zone: every zone becomes a block, blocks tile in rows by role, so zones never overlap and no device sits on a name strip. Lock a zone to keep it exactly where it is.',
      'Zones nest: drawing a small zone inside a big one draws it on top. Anything inside a zone (devices and sub-zones) always sits below its name strip: drop something on a strip and it slides down under it. Drag or resize a sub-zone past its parent\'s edge and the parent grows to hold it (parents never shrink on their own). Shrinking a zone stops at its contents.',
      'Cables pass under zone name strips, so a cable entering a zone never crosses its name.',
      'Lock a zone ({key:lock}) and it is frozen together with everything inside: nothing moves, resizes, renames or deletes. Collapse and expand still work.',
      'Copying a zone ({key:copy}, {key:duplicate}) brings everything inside it along, cables between those devices included. Each device\'s Location in the Devices table fills in from the zones around it ("HQ / Building 2 / IDF-3") unless you type your own.',
    ],
  },
  {
    id: 'shapes', title: 'Shapes', keywords: 'shape rectangle square circle triangle annotation highlight box outline fill dashed caption',
    body: [
      'Press {key:shape} and pick Rectangle, Square, Circle or Triangle in the small menu next to the toolbar, then drag on the canvas (or click for a default size). Square and circle keep equal sides.',
      'Shapes are for annotation: they never hold devices. Set the outline color, fill (None, Tint, Solid), solid or dashed line, and an optional caption (double-click or {key:edit} to type it).',
      'An outline-only shape is picked by its edge, so clicks inside it still reach what is behind. Order overlapping shapes with Bring forward {key:forward} and Send backward {key:backward}; {key:front} and {key:back} go all the way.',
    ],
  },
  {
    id: 'notes', title: 'Text notes', keywords: 'text note label comment annotation callout write type font bold size',
    body: [
      'Press {key:note}, click where the note goes and type. Enter starts a new line; Ctrl+Enter, Esc or a click elsewhere finishes. A note left empty disappears.',
      'Notes grow to fit their text. Drag the left or right handle to change the width and the text re-wraps. Size S, M or L, Regular or Bold, alignment (left, center, right), a text color and a background (None, Tint or Solid, any color) live in the panel. On a solid background the text turns light or dark by itself unless you pick a text color.',
      'Double-click a note (or select it and press {key:edit}) to edit it again. Notes show up in Ctrl+K search and in exports.',
    ],
  },
  {
    id: 'connectors', title: 'Connectors (arrows)', keywords: 'connector arrow text note shape flow diagram line annotation arrowhead dotted dashed label flowchart',
    body: [
      'Press {key:link}, click a note, shape or device, then click another. With a note or shape at either end you get an arrow; two devices still make a cable. Zones can\'t take arrows.',
      'Arrows follow whatever they are attached to and look the same in Logical and Physical. Drawing a second one the other way loops it underneath, so both stay readable.',
      'Click an arrow to set its label, arrowheads (one, both or none), solid or dotted line and color, or to reverse it. {key:delete} removes it; deleting either end removes it too.',
      'They are annotations, not cables: no ports or VLANs, not in Records or CSV, and ignored by Tidy. They copy along with both of their ends, and print and export with the page.',
    ],
  },
  {
    id: 'select', title: 'Select and move several devices', keywords: 'multi select marquee box shift click select all move group',
    body: [
      'Drag a box on empty canvas (or inside a zone) to select everything in it: devices, plus zones, shapes and notes that fit inside the box. Shift+click or Ctrl+click adds or removes one. {key:selectAll} selects everything on the page.',
      'Drag anything selected to move the whole selection. It is one undo step.',
      'Pan with Space+drag, the middle mouse button, the pan tool ({key:pan}) or the scroll wheel. Ctrl+scroll zooms.',
    ],
  },
  {
    id: 'looms', title: 'Bundle cables into a loom', keywords: 'loom bundle collapse stack ctrl+b unbundle fan out expand cables end devices auto-bundle',
    body: [
      'Select the end devices (PCs, phones, printers, cameras) and press {key:bundle}. Their cables to the shared switch fold into one loom, and the devices fold into a stacked card with a count. PCs behind phones ride inside the stack.',
      'Shortcut: select only the switch and press {key:bundle}. Its downlinks bundle side by side; uplinks to other network gear stay out.',
      'Press {key:bundle} again with the same devices, the stack or the loom selected to unbundle. It is a toggle.',
      'Logical always keeps looms stacked. In Physical, click the stack or loom to fan the cables and devices out; click any of its cables to fold it back.',
      'Auto-bundle (project settings, off by default) folds any device side with N or more end-device links into a loom.',
      'A loom only ever carries downlinks to the devices below (APs, servers, phones, PCs, printers, cameras, VMs). Uplinks and gear-to-gear cables (switch to core, core to firewall, router to ISP) are never bundled, so selecting a whole page and pressing {key:bundle} keeps the backbone visible.',
    ],
  },
  {
    id: 'groups', title: 'Group and lock devices', keywords: 'group ungroup lock unlock padlock template closet idf branch',
    body: [
      'Select devices and press {key:group}. Clicking any member then selects the whole group; double-click picks one device. {key:ungroup} breaks it up.',
      '{key:lock} locks the selection. Locked devices can be selected but not moved or deleted, and show a small padlock.',
      'Zones, shapes and notes group and lock the same way, and can share a group with devices. A locked zone freezes everything inside it too; only collapse and expand still work.',
    ],
  },
  {
    id: 'template', title: 'Copy, paste and duplicate', keywords: 'duplicate copy paste cut clipboard template branch clone ctrl+d ctrl+c ctrl+v hostname right-click context menu',
    body: [
      'Select a group (say branch-a) and press {key:duplicate}. The copy keeps the links between its devices, clears IPs, and moves hostnames to the next letter or number: branch-a-rtr becomes branch-b-rtr, sw-01 becomes sw-02.',
      'Copy and paste work the same way: {key:copy} (or {key:cut}), then {key:paste} drops the copy where the mouse is, on this page or another one. Duplicating or copying a zone brings everything inside it.',
      'Right-click anything on the canvas for the same commands in a menu: cut, copy, paste here, duplicate, rename, collapse, group, lock, bundle, restack and delete. Right-click empty canvas for Paste here, Select all, Tidy and Fit.',
    ],
  },
  {
    id: 'pages', title: 'Pages', keywords: 'page tab sheet workbook new page rename duplicate delete reorder lock unlock read-only',
    body: [
      'A project holds several pages, like sheets in a workbook. Add one with the + next to the page tabs or New > New page ({key:newPage}). {key:newProject} starts a new project.',
      'Double-click a tab (or F2) to rename it, right-click to duplicate or delete it, and drag tabs to reorder. {key:prevPage} and {key:nextPage} switch pages.',
      'Right-click a tab and pick Lock page to make it read-only: nothing can be added, moved, linked or deleted until you unlock it the same way. Locked tabs show a padlock.',
      'VLANs, background and colors are shared by the whole project. Devices, links, undo history and the pan and zoom belong to each page; a page you open for the first time fits its drawing.',
    ],
  },
  {
    id: 'tunnels', title: 'Tunnels: GRE, IPsec, DMVPN, VXLAN, WireGuard', keywords: 'tunnel vpn overlay underlay gre ipsec dmvpn vxlan wireguard hub spoke mesh site-to-site p2p point-to-point tube sd-wan',
    body: [
      'Select two or more routers, firewalls or L3 switches and press {key:tunnel} (or "Create tunnels" in the panel or the right-click menu). Pick a type and a shape: Point-to-point for two devices, Hub-and-spoke (pick the hub) or Mesh (every site to every site) for more.',
      'A tunnel is drawn as a straight, hollow tube, so it never looks like a cable. In Physical it fades to a ghost, because there is nothing to plug in. Tunnels use tunnel interfaces (Tunnel0, wg0, nve1), never a physical port. GRE and IPsec take one interface per tunnel; DMVPN, VXLAN and WireGuard share one per device.',
      'Click a tube for its interfaces, tunnel IPs and subnet, and the overlay it belongs to: name, type, color, shape and hub. Changing the shape adds or removes only the tunnels that differ. In Logical, each tube shows its subnet and the IP at each end; a short tube shows the last octets, or only its type. Turn them off with "Show tunnel IPs" in the project panel.',
      'Add a site: select the new device and choose "Add to DMVPN overlay", or use "Add a site" in the tunnel panel. Only the missing tunnels are created. A point-to-point pair becomes hub-and-spoke when a third site joins.',
      '"Rides on" is the underlay: the ISP or carrier cloud under each end. It fills in when the cables lead to one obvious cloud, and the clouds are ringed while the tunnel is selected.',
      'Tidy, looms and Connect ignore tunnels. A mesh reads best with its sites in a ring: in one straight row its tubes run over each other. Tunnels show in the legend, the Links table, CSV, images and print.',
    ],
  },
  {
    id: 'faceplate', title: 'Faceplates', keywords: 'faceplate ports front panel drill-in drill down switch router firewall port map handoff double-click jack',
    body: [
      'Double-click a switch, router or firewall (or select it and press {key:faceplate}) to open its faceplate, drawn from its port settings. A bundle has an "Open faceplate" button for its switch. A WAN / ISP cloud opens a list of its handoffs.',
      'It is view-only. Hover a port to see what is on the other end, click it to select its link, double-click it (or "Show on canvas") to jump there. Esc or a click outside closes it.',
      'On switches, VLAN | Cable changes what the port colors mean. A white dot is a voice VLAN. The table below lists every port in use, then the device\'s tunnels.',
      'The PATCHBAY brand, vents, USB and console ports are decoration, and the model number is made up from the port counts. Fill in the Model field and yours is printed instead.',
    ],
  },
  {
    id: 'table', title: 'Records', keywords: 'records table spreadsheet sheet documentation notes subnet gateway dhcp csv export devices links filter network end user',
    body: [
      'Open it with {key:table} or the table button at the bottom of the left toolbar. Drag its top edge to resize.',
      'VLANs: subnet, gateway, DHCP range and notes. Click a row to highlight that VLAN\'s links on the canvas.',
      'Devices: hostname, type, IP, model, serial, location and notes, filtered by Network, End user or All. Links: ports, mode, cable, speed and notes. Click a row to jump to it on the canvas.',
      'Everything is the same data as the diagram, so edits show up on both sides. Export CSV saves the sheet you are looking at.',
    ],
  },
  {
    id: 'vlans', title: 'VLANs', keywords: 'vlan id color add remove sort duplicate trunk access native',
    body: [
      'Add and edit VLANs in the VLANs tab of the project card (click empty canvas) or Records. A new ID is saved when you press Enter or leave the box, then the list sorts itself. Duplicate IDs or IDs outside 1-4094 turn red and are not saved.',
      'Changing a VLAN ID updates every link that uses it, on every page.',
    ],
  },
  {
    id: 'voice', title: 'IP phones and voice VLANs', keywords: 'phone voip voice vlan pc port sw port pass-through',
    body: [
      'An IP phone has two ports: SW goes to the switch, PC passes through to a computer. Wire switch to phone first, then phone to PC.',
      'The switch-to-phone link gets the Voice VLAN automatically and draws a data-to-voice gradient. The PC behind the phone lands in the phone\'s data VLAN.',
    ],
  },
  {
    id: 'routed', title: 'Routed links and ISP circuits', keywords: 'routed l3 subnet /30 /31 ip wan isp cloud circuit provider bandwidth',
    body: [
      'A Routed (L3) link carries a transit subnet and an IP on each end. Router to firewall is usually routed; it is only layer 2 when the firewall runs in transparent mode or both sit in a shared VLAN.',
      'ISP clouds store the circuit: provider, circuit ID, type, bandwidth, public IP block, handoff and support number. A cloud never runs out of handoffs: every new link gets the next one. The router-to-ISP link holds the interface IP and ISP gateway.',
    ],
  },
  {
    id: 'labels', title: 'Labels', keywords: 'label hostname move drag magnetic snap position overlap',
    body: [
      'Each label picks the side of its icon that no link crosses. Drag a label and it snaps to the nearest side, or stays nearby on a short leash. Reset it from the device panel.',
    ],
  },
  {
    id: 'search', title: 'Search the canvas', keywords: 'find search ctrl+k hostname ip jump locate',
    body: [
      'Press {key:search} and type a hostname, IP, VLAN, port, model or note. Results cover every page. Use the arrow keys and Enter to jump there; the canvas glides to the device and selects it.',
    ],
  },
  {
    id: 'files', title: 'Save, open and export', keywords: 'save open file pby patchbay export svg png image autosave download print pdf',
    body: [
      'Projects save as .pby files (readable JSON). Older .patchbay files still open. {key:save} saves, {key:saveAs} saves a copy, {key:open} opens.',
      'Save > Export holds Print / PDF ({key:print}), SVG image and PNG image (2x). Images are of the current page and lens, with or without the background.',
      'The browser also autosaves as you work, so closing the tab loses nothing.',
    ],
  },
  {
    id: 'paper', title: 'Paper layout, print and PDF', keywords: 'paper print pdf page sheet letter legal tabloid a4 a3 portrait landscape fit scale margin tile split canvas mode ctrl+p',
    body: [
      'Each page is a Canvas (endless, the default) or Paper. Switch it under Page in the project panel. Paper lays a sheet over your drawing, centered on it, turned to suit its shape and scaled to fit. Nothing in the drawing moves, and switching back to Canvas just hides the sheet.',
      'Pick Letter, Legal, Tabloid, A4 or A3, portrait or landscape, or type a scale. Size and turn keep the sheet centered; Fit to paper re-centers it on the drawing. The dashed line is the print area inside the margins.',
      '{key:print} (or Save > Export > Print / PDF) opens the preview. A Paper page prints its sheet as laid out. A Canvas page fits to one sheet or splits across several, with a sheet number in the footer to tape them together. Choose Save as PDF as the printer for a PDF.',
      'Below 60% the names print small: the preview offers a bigger sheet or a split. Prints in light mode by default (ink-friendly); background patterns and effects never print.',
    ],
  },
  {
    id: 'twinkle', title: 'Background effects', keywords: 'twinkle spark stars shooting star flare circuit pulse signal blueprint sweep copier drafting animation effects motion',
    body: [
      'Turn on Background effects in the project panel. Dots: stars brighten and fade, and a shooting star crosses empty canvas now and then. Grid: signals run along the lines like a circuit board, turning at intersections, and sparks flash at random spots. Blueprint: a copier light sweeps the sheet and ghost drafting marks are drawn in and fade.',
      'On in dark mode, off in light mode by default (each mode remembers its own setting). Effects pause while you pan, zoom or drag, stay off devices, never show in exports, and are off when your system asks for reduced motion.',
      'They are occasional on purpose: a twinkle every few seconds, a shooting star every 3 to 8 minutes, a circuit pulse or spark every so often, a blueprint sweep every few minutes.',
    ],
  },
  {
    id: 'canvas', title: 'Canvas look', keywords: 'background dots blueprint grid plain color dark mode light theme grid size',
    body: [
      'In project settings (click empty canvas) pick Dots, Blueprint, Grid or Plain, the grid size, a canvas color and a dot or line color. Light and dark mode keep their own colors.',
      'Dark mode is the moon at the top right (a sun when it is on).',
    ],
  },
  {
    id: 'legend', title: 'Legend', keywords: 'legend key vlans cables colors minimize columns',
    body: [
      'The legend at the bottom right lists the VLAN colors (Logical) or cable types (Physical) used on the page. It grows a column every 5 items, up to 4 columns, and scrolls past 20.',
      'The minus button folds it into a small pill in the corner; click the pill to open it again. It remembers how you left it.',
    ],
  },
  {
    id: 'keys-indicator', title: 'Show shortcut keys on screen', keywords: 'keypress indicator overlay presentation shortcut display',
    body: [
      'When you use a shortcut, a small pill near the bottom of the canvas shows the keys and what they did. Turn it off with "Show shortcut keys" in project settings.',
    ],
  },
  {
    id: 'credits', title: 'Credits', keywords: 'credits license cursor cursors bibata gpl open source author',
    body: [
      'Cursors: Bibata Cursor by Abdulkaiz Khatri (ful1e5), github.com/ful1e5/Bibata_Cursor, licensed GPL-3.0. Patchbay scales them and adds tool badges. The license text ships with the app as licenses/Bibata-GPL-3.0.txt; in the single-file version it is at the end of patchbay.html.',
    ],
  },
];

export const SHORTCUT_ORDER: Action[] = [
  'select', 'pan', 'device', 'link', 'trace', 'connect', 'tidy', 'table', 'lens', 'zoomReset', 'fit', 'search', 'help', 'newPage', 'newProject', 'undo', 'redo', 'selectAll', 'copy', 'cut', 'paste', 'duplicate',
  'bundle', 'group', 'ungroup', 'lock', 'delete', 'escape', 'prevPage', 'nextPage', 'save', 'saveAs', 'open', 'print',
  'faceplate', 'tunnel', 'present', 'presentAlt', 'zone', 'shape', 'note', 'edit', 'forward', 'backward', 'front', 'back',
];

/** Rank articles for a query: title hits first, then keywords, then body text. */
export function searchHelp(q: string): Article[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored = [...ARTICLES, SHORTCUTS_ARTICLE].map((a) => {
    const t = a.title.toLowerCase(), k = a.keywords.toLowerCase(), b = a.body.join(' ').toLowerCase();
    let sc = 0;
    for (const w of words) {
      if (t.includes(w)) sc += 6;
      else if (k.includes(w)) sc += 3;
      else if (b.includes(w)) sc += 1;
      else return { a, sc: 0 };
    }
    return { a, sc };
  });
  return scored.filter((x) => x.sc > 0).sort((x, y) => y.sc - x.sc).map((x) => x.a);
}

export const SHORTCUTS_ARTICLE: Article = {
  id: 'shortcuts', title: 'Keyboard shortcuts', keywords: 'keys hotkeys shortcut list ctrl',
  body: [],
};

export const keyOf = (a: string) => (a in KEYS ? KEYS[a as Action] : a);
