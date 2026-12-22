# Changelog

All notable changes to Patchbay. Versions follow [Semantic Versioning](https://semver.org).

## [1.1.2] - 2026-12-22

### Fixed
- `npm run build:site` failed on Windows at its last step, leaving the single-file download out of the site build.

## [1.1.1] - 2026-12-22

### Added
- A GitHub link in the top bar, before the zoom controls.

## [1.1.0] - 2026-12-22

### Added
- Welcome box on first open, with "Start tutorial" or "Skip and let me explore".
- Six hands-on lessons that light up what to click and move on when you do it. They run on a practice page, so your own project is untouched. Replay them from Help.

## [1.0.0] - 2026-12-22

### Added
- Single-file build (`npm run build:single`): the whole app in one `patchbay.html` that runs offline from a double-click, with fonts, icon and licence texts inside.
- Public release under GPL-3.0, with an online copy that offers `patchbay.html` as a download.

## [0.14.1] - 2026-12-22

### Changed
- Uplink modules: added 4 and 8 port 1/10/25G and a mixed 4 x 1/10G + 4 x 1/10/25G. 40G is now only offered as 2 ports.
- Removed the other 40G layouts.

## [0.14.0] - 2026-12-22

### Added
- Uplink module dropdown on L2 switches with real module layouts, 8 ports at most (1G, 1/10G, 1/10/25G, 40G and mixed).
- `samples/hq-stacks.pby`: an HQ campus with three buildings, floor closets and stacked switches.

### Changed
- L2 switches no longer set SFP+ and QSFP uplinks separately. Older files keep their ports; odd combinations show as "Custom (older file)".
- The light theme accent is a muted ink blue instead of purple.
- Stack faceplates have a large badge above each member.

### Fixed
- Two cables between the same two devices piled their port tags on one line. Each end now has one tag listing both ports.

## [0.13.0] - 2026-12-22

### Added
- Stacked switches: pick Stack (2 to 8) next to the port preset. The stack stays one device, shows a stacked icon with a ×N badge in both lenses, numbers ports by member (Gi1/0/1, Gi2/0/1) and has one faceplate per member.
- All-fiber switches: a 4 or 8 port SFP+ uplink module, with front ports Te1/0/x and module ports Te1/1/x.

### Changed
- All-fiber presets are now 24 + 4, 24 + 8, 48 + 4 and 48 + 8 SFP+.
- Faceplates are slimmer, and switch vents sit further from the ports.

### Removed
- The "Edge router" port preset.

## [0.12.3] - 2026-12-22

### Fixed
- `samples/acme-multisite.pby` and `samples/zone-stress.pby`: spine-01 and spine-02 are now 32 x QSFP with no copper or SFP+ data ports, like real spine switches. Links are unchanged.

## [0.12.2] - 2026-12-22

### Changed
- The port decides what can be plugged in: RJ45 ports on switches, routers, firewalls and other gear take copper only, and speed stops at what the ports can do. Moving a link to another port adjusts its cable and speed to match.

### Fixed
- Faceplates drew a fiber link on a copper slot as an RJ45 jack. It now shows as a cage with an amber lamp, and the link is flagged in its panel and in Records.
- `samples/stress-500.pby` ran fiber into copper ports on its distribution switches; they are all-fiber now.

## [0.12.1] - 2026-12-22

### Added
- Trace: click a device to light every cable on it, with port names and a card listing them.

### Fixed
- Where cables to a column of devices run on top of each other, clicking picked whichever was drawn last. It now picks the one ending next below the click (Trace, Select and right-click).

## [0.12.0] - 2026-12-22

### Added
- Performance mode for big pages: offered once when a page passes 150 devices, with a switch in the Project panel. Flat cable colors, no background effects, edge fade, toolbar brush stroke or label halos, and labels settle when a drag ends.
- `samples/stress-500.pby`: 500 devices and 1,000 links.

### Changed
- Big pages lay out many times faster (on the stress sample: Logical about 0.9 s to 0.07 s, Physical 5 s to 0.3 s), with the same label and port tag placement as before.
- Hovering a device no longer redraws the whole page.

### Fixed
- A hand-edited or damaged file could leave a blank window; missing or unknown values are now filled in. An autosave that can't be read is set aside instead of overwritten.
- Open now asks before replacing unsaved work, and a file that fails to open no longer becomes the target of the next Save.
- Typing in a field or dragging a color picker made one undo step per keystroke and could push everything else out of undo history.
- Ctrl+S and Ctrl+O inside a field opened the browser's dialogs instead of Patchbay's.
- PNG export of a very large drawing could fail; it now exports at a lower scale.

## [0.11.0] - 2026-12-22

### Added
- Trace tool in the Logical view (toolbar or F): click a cable or bundle to light up the devices it connects, with port names on the line and a card listing ports, mode, VLANs and speed. Click empty canvas to reset. Editing is off while tracing.

## [0.10.1] - 2026-12-22

### Changed
- Presentation laser is lighter: the dot is now a real cursor (no lag behind the mouse) and smaller, and its tail is shorter, thinner, smoother and fades out.

## [0.10.0] - 2026-12-22

### Changed
- Device icons redrawn on the canvas's own pixel grid: thinner 2px lines, solid arrowheads and a faint fill. Used on the canvas, device drawer, search, records table and faceplate.
- Toolbar and top bar icons redrawn to match.

### Removed
- The patch panel device (already gone from the drawer since 0.5.6). One in an older file opens as an L2 switch with its name, ports and cables.

## [0.9.1] - 2026-12-21

### Fixed
- Tidy could flash a zone inside out for one frame (and log an error): the glide no longer starts slightly in reverse.
- On very large screens the faceplate's port tooltip landed far from its port.
- The Records drawer now re-fits when the window is resized, and its drag handle responds right away on short windows.

## [0.9.0] - 2026-12-21

Polish pass: sharper, and at home on more screen sizes.

### Added
- Inter and JetBrains Mono now ship inside the app (SIL OFL, licences in `public/licenses`), also inside exported SVG/PNG and printouts. Text no longer depends on the fonts a PC happens to have.
- Canvas zoom goes to 800% (was 300%).
- Very large screens (2400px and wider) get a bigger top bar, toolbar and panels.

### Changed
- With nothing selected, the Project / VLANs panel starts folded.
- Bigger faceplate and faceplate text.
- Dropdowns are drawn in Patchbay's style (Chrome and Edge; other browsers keep their own). Color swatches have a visible edge.
- Panels and the drawing sit on whole screen pixels.

### Fixed
- The top bar no longer runs into itself on narrow windows.
- The Records drawer no longer pushes the page tabs over the toolbar; on short windows the toolbar tightens and the drawer gives way.

## [0.8.1] - 2026-12-21

### Changed
- Cursors are about 15% smaller.

## [0.8.0] - 2026-12-21

### Added
- **Connectors** for notes and shapes (Text 1 → Text 2 → Text 3). Press C and click the two ends; a device can be one of them. Arrows follow their ends, show in both lenses, and take a label, arrowheads, dotted line and color. A second arrow between the same two loops underneath. They are annotations, not cables.
- **Tunnel IPs on the canvas.** In Logical each tube shows its subnet and the IP at both ends, shortened to the last octet when the tube is short. A "Show tunnel IPs" switch in the project panel hides them.

### Changed
- The red and green laser swatches show only while the laser is the selected tool.
- **New cursors:** [Bibata](https://github.com/ful1e5/Bibata_Cursor) by Abdulkaiz Khatri (ful1e5), GPL-3.0, black on light and white on dark, with Patchbay's tool badges.
- **Presentation mode starts on a new pointing-finger tool** (X), first on the toolbar before the laser. Drag to move, click to spotlight.
- A selected tunnel no longer draws moving dots over its text, and only shows IP tags when they aren't already written on it.

## [0.7.2] - 2026-12-21

### Changed
- **Documentation table is now Records.**

### Fixed
- **Smooth laser.** The tail is one curved, tapering stroke instead of a chain of straight pieces with visible joints, and it takes every mouse sample the browser has.

## [0.7.1] - 2026-12-21

### Changed
- **Pastel defaults.** VLANs, zones, shapes, notes, tunnels, cable jackets, faceplate ports and the app's accent color are softer in both themes. Fiber keeps its standard hues. VLAN, zone and custom colors saved in a project stay as they are; tunnels and cables without a custom color follow the new defaults. The samples use the new colors.
- **Light mode is a touch grayer.** The old canvas color is still in the canvas color presets.
- **Presentation toolbar** is now a rail on the left, like the editor's. It hides, and comes in only when the pointer nears the left edge, so it never covers the drawing or fights the macOS Dock.
- **Page tabs and legend sit on the bottom edge** (still above the documentation table when it is open). The active page has an outline in light mode too.
- **Dark / Light mode is an icon** with a tooltip.
- **Shortcuts for one hand:** Draw link and Connect are C (was L), Text note is T (was N), Pan is X (was H), Documentation table is R (was T). Help is updated.
- **Patchbay cursors everywhere:** buttons, menus, panels and presentation mode, with a new pointing hand and highlighter cursor.

### Added
- **Laser color:** red or green, under the Laser button or by pressing L again. Remembered.
- **Alt+N** new page and **Alt+Shift+N** new project, shown in the New menu.

### Fixed
- Four or more tunnels between one pair slim down so the outer ones reach the devices instead of floating past them.
- A tunnel between two devices that are also cabled runs beside the cable instead of on top of it.

## [0.7.0] - 2026-12-21

### Added
- **Presentation mode.** Present button beside Logical | Physical, or F5 / Ctrl+Enter. Full screen and read-only; pages are slides framed on their paper sheet or drawing. Arrows, PgUp/PgDn and Space move, P switches lens, Esc backs out (spotlight, then zoom, then exit) and returns you to where you were.
- **Laser** (L) with a short tail. Click a device or cable to spotlight it while the rest dims.
- **Highlighter** (H): marks hold 4 seconds, then fade over 2.
- **Path trace** (T): click two devices to light every shortest cabled route. Ignores tunnels; never passes through a server, PC, printer, camera or VM. Not a routing lookup.
- **Zoom:** scroll zooms at the pointer, drag pans, double-click inside a zone flies into it, 0 reframes.

## [0.6.1] - 2026-12-21

### Changed
- Faceplate trunk ports blend their VLAN colors into one smooth gradient instead of hard stripes. Access (untagged) ports stay one solid color.

## [0.6.0] - 2026-12-21

### Added
- **Tunnels.** Select routers, firewalls or L3 switches and press U (or Create tunnels in the panel or right-click menu). Types: GRE, IPsec, DMVPN, VXLAN, WireGuard. Shapes: point-to-point, hub-and-spoke (pick the hub) and mesh. They draw as straight, hollow, translucent tubes labeled with their type, and fade to a ghost in Physical.
  - Tunnels use tunnel interfaces (Tunnel0, wg0, nve1), never a physical port. GRE and IPsec take one per tunnel; DMVPN, VXLAN and WireGuard share one per device.
  - Every set of tunnels is saved as an overlay with a name, type, color and shape. Adding a site creates only the missing tunnels; changing the shape or hub keeps the tunnels that still fit. Two overlays between the same devices run side by side.
  - Underlay: each end can name the ISP or carrier cloud it rides on. It fills in when the cables lead to one obvious cloud, and those clouds are ringed while the tunnel is selected.
  - In the legend, the Links table (interfaces editable there), CSV (new Overlay and Underlay columns), search, SVG, PNG and print. Copying sites copies their overlay. Tidy, looms and Connect ignore tunnels.
- **Faceplates.** Double-click a switch, router or firewall (or press Enter, or Open faceplate in the panel, right-click menu or on a bundle) for a front-panel view built from its port settings, any mix of ports, on more rack units when one is full. Hover shows the far end, click selects the link, Show on canvas jumps to it. VLAN or Cable colors on switches, a white dot for a voice VLAN, and a table of the ports in use. View-only. A cloud opens its circuit details and handoffs.
- **25G** link speed. **24 and 48** SFP 1G ports.
- **Sample:** `wan-tunnels.pby`.
- **New logo:** in the top bar, on the browser tab (follows the OS light/dark setting) and as a faint one-color mark on faceplates. The full icon set is in `brand/`.

### Fixed
- Double-clicking a device in a group now picks just that device, as the help always said. The drag was swallowing the second click.
- "Use project style" in the link panel looks like a link instead of a bare browser button.

### Files
- Projects with tunnels open in 0.5.6, but tunnels show there as plain routed cables, and saving from 0.5.6 drops the overlays, so 0.6 discards those tunnels. Older files open here unchanged.

## [0.5.6] - 2026-12-15

### Changed
- **Print / PDF lives in Save > Export.** The Save menu now has one Export section: Print / PDF, SVG image and PNG image (2x). The Print button is gone from the page panel; Ctrl+P still opens the preview.
- **Compact device drawer.** The device library is now a smaller popover beside the toolbar rail: four columns, smaller tiles, and three groups (Network, Compute, End devices) with short tile names (AP, Voice GW, Win VM...; hover a tile for the full name). It sits centered between the top bar and the page tabs and never covers the tabs; on a short window it scrolls instead.

- **End devices have realistic ports.** PCs, printers, cameras and desktop VMs have two (eth0, eth1); an AP has eth0 and Console; IP phones keep SW and PC. Servers, hypervisors and server VMs keep four NICs. Linking to a device with no free port now says so in a toast instead of doing nothing. Files with links on ports past the new limit (a camera on eth3) keep them.
- **VM links are virtual.** Any link to a VM is drawn dashed in both lenses, with its port tags as usual. The host end takes vSwitch ports (vSwitch0/1, vSwitch0/2, always one more free) instead of using up the host's physical NICs. In Physical it has no cable type: the link panel, the Links sheet, the CSV and the legend say Virtual (vNIC).
- **Samples:** hypervisor-to-VM links in `network-core`, `big-campus` and `acme-multisite` now use vSwitch ports. Tidy output on every sample page is unchanged (checked before/after).

### Removed
- **Patch panel** is no longer offered in the drawer. Files that already have one still open, draw and edit as before.

### Fixed
- **Tooltips stay on screen.** The collapsed legend pill's tooltip used to drop below the bottom of the window. Tooltips now open above when there's no room below (and the other way round), and slide sideways to stay inside the window.

## [0.5.5] - 2026-12-15

### Changed
- **Tidy works zone by zone.** On a page with zones, Tidy now starts from the zones instead of fixing them up afterwards. Working from the innermost zone out, each zone's own devices get the usual top-down tree, and every zone inside it is a solid box. The pieces stack in rows by role (whatever feeds the rest goes on top), sit side by side in uplink-port order (then by name: Rack A01, A02, A03), and each row slides to line up under its uplinks. Each box is sized the way a zone re-fits, name strip included, so zones never overlap and no device lands on a name strip or on a zone it isn't in. Gear outside every zone (ISP clouds, spines) is the top row above the zones it feeds. This fixes the HQ campus page in `acme-multisite.pby`, where Data hall, BLDG 2 and MDF used to pile on each other.
- **Redundant pairs sit side by side in zones.** On a zoned page, a pair cabled to each other that each have their own uplink (fw-01/fw-02, core-01/core-02) shares a row instead of stair-stepping. A daisy chain (a switch with no uplink of its own) still hangs below.
- **A branch router heads its branch.** In a zone, a device cabled up to something outside the zone (a branch router to the MPLS cloud) starts the zone's tree, so the branch's local ISP cloud hangs beside it instead of sitting on top.
- **Shapes and notes on zoned pages.** A shape drawn around devices (the "Security edge" box round the firewalls) re-wraps those devices with the same margins. Other shapes and notes move to a column on the right of the zone they sit in; page-level ones go in a row under the drawing.
- **Locks:** one locked zone or one locked device anchors the page and everything else lays out around it. With more than one, Tidy falls back to the 0.5.4 behavior.

### Unchanged
- Pages without zones (network-core HQ campus and Data center, both big-campus pages) produce byte-identical Tidy output; checked before/after. Tidying a selection works as before.

## [0.5.4] - 2026-12-15

### Fixed
- **WAN/ISP clouds take as many links as you need.** A cloud used to stop at two handoff ports, so an MPLS cloud couldn't reach a third branch. It now always offers one more (Handoff, Handoff 2, Handoff 3...). Existing files are unchanged.
- **Tidy keeps both spines on top.** On a spine/leaf page with no cable between the spines, Tidy used to drop spine-02 under the leaves (or inside a rack zone). A redundant pair like that now shares the top row, spread evenly over the leaves. Every other Tidy result in the sample projects is unchanged, the HQ and WAN pages included (I checked every page of all five samples, before and after). Clouds are left out: a second ISP still hangs off its own edge router.
- **Tidy keeps devices off zones they aren't in.** Nothing lands on a zone's name strip any more: devices above a zone (the spines over DC-1) get a clear gap with room for their cables, and a device that drifts onto a neighbour zone is moved past it. Zones that aren't nested no longer overlap when Tidy can pull them apart (Front office and Back office in the branch kit). End devices under one switch stay grouped by zone, in switch-port order. Each fix shifts a whole band of the drawing, so rows and columns stay straight. Locked zones and their contents never move. Pages without zones are untouched.

## [0.5.3] - 2026-12-14

### Added
- **Paper layout.** Each page is either a Canvas (endless, the default) or Paper; switch it under Page in the project panel. Paper lays a sheet over the drawing: centered on it, turned portrait or landscape to suit its shape, and scaled to fit (never above 100%). Nothing in the drawing moves, and switching back to Canvas just hides the sheet (the setup is kept). Letter, Legal, Tabloid, A4 and A3; a scale box; changing size or turn keeps the sheet centered and its scale; Fit to paper re-centers it. A dashed line marks the print area inside the margins, and a caption above the sheet shows size, turn and scale. Saved per page in the `.pby` file; new pages start as Canvas; Fit to screen takes in the whole sheet.
- **Print / PDF** (Ctrl+P, Save > Print / PDF, or the page panel): a full-screen preview. A Paper page prints its sheet as laid out; a Canvas page fits to one sheet or splits across several. Split has its own scale, and each sheet's footer carries the project, page, sheet number and scale so they tape together. Below 60% the preview (and the page panel) warns that names print small and offers the next sheet size that fits readably, or a split. Prints in light mode by default (ink-friendly) without touching the app's theme; background patterns and effects never print. "Save as PDF" in the print dialog makes the PDF.
- **Three test projects** in `samples/` for zones, folds, locks and paper: `acme-multisite.pby`, `branch-kit.pby` and `zone-stress.pby`.

### Fixed
- **Physical port tags stay with their owner.** A tag crowded by labels or a zone strip used to wander along the whole cable and up to three tag-widths off it, ending up beside the far device (a-sw1's Gi1/0/2 sitting next to a-sw2). Now a tag stays in its own half of the cable (or on its own drop for a bus cable) and at most one step off the line. On a cable too short for a tag at each end (phone to PC), the two ports become one stacked pair mid-cable, upper device's port on top.

## [0.5.2] - 2026-12-14

### Added
- **Copy, cut and paste** (Ctrl+C, Ctrl+X, Ctrl+V). Paste lands where the mouse is, on the same page or another one; with the mouse off the canvas, each paste steps down and right. Copies follow the duplicate rules: links between copied devices come along, hostnames move to the next number or letter, IPs are cleared.
- **Right-click menu** on the canvas, styled like the page-tab menu, with each command's shortcut. On a device, zone, shape, note or selection: Cut, Copy, Paste here, Duplicate, Rename / Edit text, Collapse or expand, Group / Ungroup, Lock, Bundle links, Bring forward / Send backward, Delete. On a cable: Delete link; on a loom: Unbundle. On empty canvas: Paste here, Select all, Tidy layout, Fit to screen. Right-clicking something outside the selection selects it first.
- **Nesting rules for zones.** Sub-zones and devices inside a zone always sit fully below its name strip: drop or draw something on a strip and it slides down under it. Dragging or resizing a sub-zone (or a device, shape or note) past a parent's left, right or bottom edge grows the parent, and the growth passes up to the zones around it. Zones never shrink on their own, and resizing a zone stops at its contents.
- **Text notes:** alignment (left, center, right), a background (None, Tint or Solid) with color swatches and a custom picker, and text that turns light or dark on a solid background unless you pick a text color.
- **Custom cursors** for the canvas, drawn like the icon set: select, move, pan and grab hands, link, place device, draw zone, draw shape, text, four resize cursors, pick hub and locked. Dark ink with a light halo in light mode, the reverse in dark mode, sharp on high-DPI screens.
- **Brush-stroke tool highlight:** the active tool's highlight paints in from the side you clicked (from the left when you use a key) and the old one is wiped off. Instant with reduced motion.

### Changed
- **Duplicating or copying a zone brings everything inside it** (devices, the cables between them, nested zones, shapes and notes). Before, only the empty box was copied.
- **Locked zones freeze their contents.** A locked zone and everything inside it can't be moved, resized, renamed, recolored or deleted; their panel fields are read-only. Collapse and expand still work.
- **The collapse button is the zone's own top-right corner**, cut off by a thin divider, so its radius always matches the zone. On a collapsed strip it is the strip's right cap.
- **Cables pass under zone name strips**, so a cable entering a zone never crosses its name.
- **Physical:** a port tag that would sit on a device's name or a zone's name strip slides along its cable to a clear spot. Routing is unchanged.

### Fixed
- Double-clicking a zone's name strip (or a shape or note) now starts renaming. The drag code was swallowing the double-click.

## [0.5.1] - 2026-12-13

### Added
- **Collapse zones.** Every zone has a button at the right end of its name strip. A zone with no sub-zones folds down to its name strip ("BLDG 1 · 2 devices"); its devices hide and cables from outside end at the strip, merged to one per outside device. A zone with sub-zones (HQ holding BLDG 1 and BLDG 2) folds or unfolds all of them at once and stays open itself; the folded buildings stack up like an accordion and HQ shrinks to fit. Gear sitting directly in the parent stays visible. Display only: nothing stored moves, and expanding puts everything back. Saved per zone and shown in exports. Also in the zone's panel.
- **Zone-aware Tidy.** Devices in the same zone stay together, with extra room between zones, and each zone re-fits around its own devices afterwards (inner zones first, notes and shapes inside ride along). Locked zones stay put.

### Changed
- The Project settings and the VLAN list share one card on the right with two tabs, **Project** and **VLANs · N**, instead of two stacked cards that each scrolled. The card remembers the tab, uses the full height with one scrollbar, and Add VLAN stays pinned at the bottom.

## [0.5.0] - 2026-12-13

### Added
- **Zones** (Z): a tinted, rounded area with a name strip for a site, building or closet. Drag to draw (or click for a default size) and type the name. Grab it by the strip or the edge; the inside stays free for box-selecting. Moving a zone moves every device whose center is inside it plus the zones, shapes and notes that fit in it, so nested zones carry their contents. Eight handles resize it from any side or corner. Seven tints.
- **Location from zones:** the Devices table and the device panel show each device's location from the zones around it ("Branch A · Phoenix", or "HQ / Building 2 / IDF-3" when nested). Typing a location overrides it. CSV export includes it.
- **Shapes** (S): rectangle, square, circle and triangle, picked from a small menu next to the toolbar. Outline color, fill (None, Tint, Solid), solid or dashed line, optional caption. Square and circle keep equal sides. Outline-only shapes are picked by their edge.
- **Text notes** (N): click and type. Notes grow to fit their text and re-wrap when you drag the side handles. Size S/M/L, Regular or Bold, color. Ctrl+Enter, Esc or a click elsewhere finishes; an empty note disappears.
- Zones, shapes and notes work like devices: box-select, Shift+click, Ctrl+A, move together with devices, group, lock, duplicate, delete, undo, Ctrl+K search, SVG/PNG export. Enter renames or edits the selected one. Bring forward / send backward with Ctrl+] / Ctrl+[ (Shift for front / back).
- Help articles for zones, shapes and notes.
- `samples/network-core.pby`: the WAN page now has a zone per site, a highlight around the carrier cloud and a note.

### Changed
- Tidy on a WAN page: the head-end router (its only cables go to a carrier cloud that also reaches other routers, like the HQ end of an MPLS) sits on top, the cloud under it, the branches below. An internet cloud above an edge router that leads on into the site stays on top as before.
- The left-to-right Tidy direction is gone from the code. Tidy is top-down only.
- Fit to screen includes zones, shapes and notes.
- Files: pages may carry `items` (zones, shapes, notes). Older files open with none; 0.4 opens a 0.5 file but drops its items.

## [0.4.7] - 2026-12-13

### Changed
- Port tags: in Physical each port tag sits next to the device that owns the port (on a bus, the switch's port at the top of the drop and the device's port just above the device; phone to PC, "PC" under the phone and "eth0" over the PC). In Logical, a clicked cable shows its two ports together as a pair, the upper device's port on top.
- Tags never overlap: a tag tries more spots along its cable and slides off to the side when the cable is crowded (busy cores). A test checks every page of both sample projects, before and after Tidy, in both lenses.
- Voice gateway icon: the router icon (circle and four arrows) with a small circle and a V in the middle.
- Right-angle is the default cable style for new projects. Saved files keep their own setting.

### Added
- `samples/network-core.pby`: infrastructure only (HQ campus, data center, WAN and branches), how a network engineer would draw it.

## [0.4.6] - 2026-12-13

### Fixed
- Selecting a whole page (switches, routers and end devices) and pressing Ctrl+B hid the backbone: each switch's loom swallowed its uplinks to the cores and folded the cores into its stack. Looms now only carry downlinks to the devices below (APs, servers, phones, PCs, printers, cameras, VMs); uplinks and gear-to-gear cables are never bundled, by hand, switch-only Ctrl+B or Auto-bundle. Files saved with such looms heal when opened.
- A long straight cable (like an IDF uplink) showed both port tags next to the lower device. Only short drops (phone to PC) stack their tags now; long cables have one tag at each end.
- Phone labels sat on top of the phone, over the SW tag and the cable. They now sit just beside the cable below the phone, and Tidy leaves a little more room between a phone and its PC.

### Changed
- Tidy lines up the devices under a switch in switch-port order, left to right (Gi1/0/1 first), like the patch panel; past 16 they wrap to a second row. Names no longer read backwards on the left half.
- Devices of one kind under the same switch put their labels on the same side.
- Legend: a new column every 5 items (up to 4, scrolls past 20), and a minimize button that folds it into a small pill in the bottom-right corner (remembered).
- Background effects are occasional now instead of nonstop: a twinkle every few seconds, a shooting star every 3 to 8 minutes, circuit pulses and sparks every so often, a blueprint sweep every few minutes. The blueprint scanner and the circuit lights are about half as bright.

## [0.4.5] - 2026-12-13

### Changed
- The "Twinkle" toggle is now called **Background effects**.
- Dots: up to 7 stars twinkle at once, and stars and shooting stars are dimmer.
- Grid: up to 6 signals run at once, dimmer, and **sparks** flash at random grid intersections (a tiny burst that dies in under half a second, kept off devices).
- Blueprint: the copier sweep is about half as bright and the ghost drafting marks a touch dimmer.
- Effects are still in test mode (back to back) while you tune them.

## [0.4.4] - 2026-12-13

### Added
- Cable style in the project panel (Layout): **Auto** (default: right-angle bus from each switch down to its devices, curves between the gear above), **Curved** or **Right-angle**. Links follow it; picking a route on one link overrides it and the panel says Custom ("Use project style" undoes it, "Reset N custom cables" clears them all). Older files open with every cable following Auto, except ones you had set to Straight.
- Twinkle, background effects (project panel): Dots get twinkling stars and shooting stars across empty canvas; Grid gets circuit pulses that run along the lines and turn at intersections; Blueprint gets a copier-light sweep and ghost drafting marks (dimension lines, registration crosshairs) drawn in by an invisible pen. On in dark mode, off in light by default. Paused while panning, zooming or dragging, kept off devices and the selection, never exported, off with reduced motion. **Test mode:** effects run back to back for tuning; they become occasional later.

### Changed
- Every cable a switch sends down now runs on the bus (APs and servers too, not just end devices). Tidy no longer rewrites cable routes; the Auto cable style does it.
- Physical port tags on a bus sit on each device's drop (switch port above, device port just over the icon) instead of piling up on the bus; the same on a short straight phone-to-PC cable. Labels get a thin canvas-colored halo so a cable passing behind them stays readable.

### Fixed
- Refreshing the page switched dark mode back to light.
- Pan and zoom were shared by all pages. Each page now keeps its own view, saved in the .pby; a page you open for the first time fits its drawing.

## [0.4.3] - 2026-12-12

### Changed
- Tidy is compact now: end devices gather in a cluster centered under their switch, phone-and-PC columns in the middle, other kinds flanking left and right, staggered so labels don't collide and the outer ones sit a bit lower so cables come in from above. Busy switches get a second band instead of an endless row.

- Tidy turns the cables from a switch down to its end devices into Right-angle "bus" runs: they leave the middle of the switch, share one horizontal bus just under it and drop straight into each device. One undo reverts layout and cables together.
- Right-angle cables that run downward always bend on a bus just under the upper device, so a switch's cables share one line even when the devices below sit at different heights. Right-angle corners are rounder (up to 24px) with a squircle-style curve to match the icons.
- Clicking a device in the library stacks it under the last one you clicked in (about 100px apart, skipping taken spots, view follows) instead of piling them in the middle of the screen.
- Fit to screen has a clearer icon (corner brackets around a tiny diagram) and a shortcut, Shift+1.
- VLANs moved to their own card under the project card, with its own minimize button.
- Removed the Tidy direction setting; Tidy is always top-down for now.

### Added
- Lock page (right-click a page tab): nothing on the page can be added, moved, linked or deleted until you unlock it. The tab shows a padlock; the lock is saved in the file.

### Fixed
- Right-clicking a page tab did nothing: the menu was drawn off-screen. It now opens above the tab with Rename, Duplicate, Lock page and Delete (with a confirm).
- The shortcut key pill used light colors in dark mode.
- Tidying only the end devices (without their switch) lined them up in one long row off to the side. The switch they hang off now acts as a fixed anchor and they gather under it.

## [0.4.2] - 2026-12-12

### Added
- Connect many at once: select end devices plus their switch and press L (or "Connect N to sw-01" in the panel). Selected only the end devices? L or "Connect to…", then click the switch; dashed previews follow the cursor and Esc cancels. Loose PCs daisy-chain behind the nearest selected phone with a free PC port first (in the phone's data VLAN); the rest go to the switch. Ports go left to right so cables don't cross, phones plug in on SW with the voice VLAN, devices that already have a cable are skipped, out-of-ports is reported. One undo step.
- Tidy (Alt+Shift+F, "Tidy page" in the project panel, "Tidy selection" for a selection): re-stacks devices by role (ISP and routers, firewall, core, access switches, then end devices in rows under their switch, grouped by kind, each PC under its phone). Locked devices stay put and the tree moves to meet them. Devices glide into place; one undo puts it back. Top-down or Left-to-right in the project panel.
- Help articles for both, and they show in the shortcut list.

### Changed
- Lock / unlock is now Ctrl+L (was Ctrl+Shift+L).

## [0.4.1] - 2026-12-12

### Fixed
- Ctrl+B needed two presses to unbundle when Auto-bundle was on: the manual loom came apart and an automatic loom grabbed the same cables right back. Unbundled cables now stay out of auto-bundling until you bundle them again.
- After unbundling, the switch stays selected, so the next Ctrl+B bundles it again (before, nothing was selected and Ctrl+B just showed "Nothing to bundle").
- Delete on a loom unbundles it and clears the selection, so a second Delete can't take the switch with it.

## [0.4.0] - 2026-12-12

### Added
- Stacked looms: bundling folds the end devices into one stacked card with a cable count and a summary ("1 AP · 1 server"), and the loom runs from the switch into the stack. PCs behind phones ride inside. Logical always shows the stack; in Physical, click the stack or loom to fan everything out and click any cable to fold it back. Drag the stack to move all its devices.
- Ctrl+B is a true toggle: with devices that are already in a loom (or the loom itself) selected, it unbundles.
- Ctrl+B with only a switch selected bundles its downlinks side by side and leaves uplinks to other network gear out. Auto-bundle also skips network gear now.
- Devices and Links sheets in the documentation table. Devices: hostname, type, IP, model, serial, location, notes, with a Network / End user / All filter and counts. Links: ports, mode, VLANs, cable, speed, notes. Click a row to glide to it on the canvas. CSV export for every sheet.
- Help panel (? or the Help button): search box, common searches, every feature documented, and a shortcut list built from the app's own key list.
- Shortcut indicator: pressing a shortcut shows the keys and the action near the bottom of the canvas. Turn it off with "Show shortcut keys" in project settings (a personal preference, not saved in the project).
- Canvas search (Ctrl+K): find devices, links and VLANs by hostname, IP, port, model, serial, location, circuit or notes across every page; Enter switches page and glides to it.
- Canvas and dot/line colors for every background, with presets and a custom picker, kept separately for light and dark mode.

### Changed
- Project files are now .pby. Older .patchbay files still open.
- The zoom bar sits at the right of the top bar, next to Help and Dark mode.
- Dots are a touch thinner, the canvas has a barely-there radial wash, and the dots and grid lines fade softly toward the edges. None of it is exported.

## [0.3.0] - 2026-12-12

### Added
- Pages: a project holds several diagram pages, with tabs along the bottom. + adds a page; double-click or F2 renames; right-click to duplicate or delete; drag tabs to reorder; Alt+PgUp / Alt+PgDn switch pages. VLANs and canvas settings are shared by the whole project; devices, links and undo history are per page.
- Cable looms: select devices and press Bundle (Ctrl+B) to bundle the links they share with one switch. A loom is a single trunk with a count badge that splits near the far ends. Logical keeps looms bundled; in Physical, click a loom to fan it out and click any of its cables to fold it back. Unbundle with the same button or key.
- Auto-bundle setting (off by default) in project settings: bundle automatically at N or more links leaving the same side of a device.
- Groups: Group (Ctrl+G) / Ungroup (Ctrl+Shift+G). Clicking a member selects the whole group, double-click picks one device. Duplicating a group makes a branch template: hostnames move to the next letter or number, IPs are cleared.
- Lock (Ctrl+Shift+L) for single devices or groups: still selectable, but they don't move and Delete skips them. A small padlock marks them on the canvas.
- Documentation table (T, or the table button at the bottom of the left toolbar): a resizable drawer with a VLANs sheet (subnet, gateway, DHCP range, notes, links using it). Edits sync with the diagram; clicking a row highlights that VLAN's links on the canvas; Export CSV. Devices and Links sheets come in 0.4.
- Notes field on links.
- Shortcut hints everywhere: tooltips on icon buttons and gray shortcut text next to labeled buttons and menu items (⌘ on Mac).

### Changed
- The top bar is docked full width. Left: New (New project, New page), Open, Save (Save project, Save as, Export as image SVG/PNG), Undo, Redo. Center: Logical/Physical. Right: zoom bar, then Dark mode.
- VLAN IDs commit when you press Enter or leave the box, then the list sorts by ID. Duplicate or out-of-range IDs show in red and aren't saved. Changing an ID updates every link that uses it, on every page.
- Color swatches (VLAN colors, custom link color, legend, VLAN chips) are squircles.
- File format v2 (projects with pages). v0.1 and v0.2 files open as a one-page project.

### Fixed
- Links no longer show through the camera icon. Every icon now has a mask, with a test to keep it that way.

## [0.2.0] - 2026-12-12

### Added
- Multi-select: drag a box on empty canvas, Shift or Ctrl+click to add or remove, Ctrl+A for all. Dragging any selected device moves the group (one undo step). Delete and Ctrl+D act on the group.
- Zoom bar in the top bar, right of Logical/Physical: minus, percent (click for 100%), plus, fit.
- IP phone device with SW and PC ports. Switch-to-phone links get a Voice VLAN (drawn as a data-to-voice gradient); the phone's PC link inherits the data VLAN.
- Printer device.
- Minimize button on the properties panel; it folds into a thin bar.

### Changed
- Voice gateway icon is now a router circle with a bold V.
- IP is optional for IP phones, endpoints, cameras and printers; labels show "DHCP" when blank. Hostname is still required everywhere.
- Panning is Space+drag, middle mouse, the H tool, or scroll. A plain drag on empty canvas now box-selects.
- Smoother scrolling and zooming: wheel input is batched per frame, zoom eases to its target, and the canvas moves without re-rendering the panels.

## [0.1.0] - 2026-12-12

First working build, from the approved design (Direction A light, B dark).

### Added
- Infinite canvas with pan and zoom; dotted, blueprint, square grid and plain backgrounds with adjustable grid size; snap to half-grid.
- Floating pill toolbar (select, pan, device, link) with squircle states and single-key shortcuts.
- Device library flyout with the round 4 icon set: router, L2/L3 switch, firewall, AP, WLC, voice gateway, server, hypervisor, Windows/Linux (server) VMs, ISP cloud, endpoint, camera, patch panel. Drag and drop or click to add.
- Links that stay centered on their devices, with Curved, Straight and Right-angle routes; per-port attachment from free ports.
- Access, Trunk and Routed (L3) link modes; subnet and end IPs for routed and WAN links.
- Logical lens: VLAN colors and trunk gradients, routed and WAN colors. Physical lens: cable jacket colors with fiber casing, speed as line weight, port tags.
- Magnetic device labels with automatic side choice and a collision pass for labels and port tags.
- Properties panel for devices (hostname, IP, ports, circuit, details), links and the diagram (background, grid, VLAN list).
- Automatic legend, including a "Custom" entry for recolored links.
- Light and dark mode.
- Save and open `.patchbay` JSON files, browser autosave, SVG and PNG export.
- Undo and redo, duplicate, delete.
- Unit tests for routing, label snapping, link colors, ports and the file format.
