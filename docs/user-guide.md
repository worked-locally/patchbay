# Patchbay user guide

Press **?** inside the app for the same help, searchable.

## Keys and tools

| Key | Action |
|---|---|
| V | Select tool. Drag on empty canvas to box-select |
| Double-click a switch, router, firewall or cloud (or Enter) | Open its faceplate (a cloud: its handoffs) |
| U | Create tunnels between the selected routers, firewalls and L3 switches |
| Shift/Ctrl + click | Add or remove a device from the selection |
| Ctrl+A | Select everything on the page |
| X, hold Space, or middle mouse | Pan |
| D | Device drawer: Network, Compute, End devices (drag a device onto the canvas, or click it) |
| C | Link tool: click one device, then the other. A note or shape at either end draws a connector arrow instead. With several devices selected: connect them all to one switch |
| F | Trace a cable (Logical view): click one to see its two devices and ports; click empty canvas to reset |
| Alt+Shift+F | Tidy the layout (selection, or the whole page) |
| P | Switch Logical / Physical |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+D | Duplicate the selection (a group duplicates as a template; a zone brings everything inside it) |
| Ctrl+C / Ctrl+X / Ctrl+V | Copy / cut / paste where the mouse is (works across pages) |
| Right-click | Menu with the commands for whatever is under the pointer (or Paste here, Select all, Tidy, Fit on empty canvas) |
| Ctrl+B | Bundle the selected devices into a stacked loom (or just a switch: its downlinks); press again to unbundle |
| Ctrl+K | Search every page by hostname, IP, VLAN, port or note |
| ? | Help |
| Ctrl+G / Ctrl+Shift+G | Group / ungroup |
| Ctrl+L | Lock or unlock |
| R | Records |
| Alt+N / Alt+Shift+N | New page / new project |
| Alt+PgUp / Alt+PgDn | Previous / next page |
| Delete | Delete the selection |
| Ctrl+S / Ctrl+Shift+S / Ctrl+O | Save / save as / open a `.pby` project |
| Ctrl+P | Print / PDF preview |
| F5, Ctrl+Enter | Present |
| Ctrl + scroll (or pinch) | Zoom; plain scroll pans |
| 0 | Reset zoom (or use the zoom bar in the top bar) |
| Shift+1 | Fit to screen |
| Z | Zone tool: drag a box for a site, building or closet |
| S | Shape tool: rectangle, square, circle or triangle |
| T | Text note: click and type |
| Enter or double-click | Rename the selected zone, or edit a note or caption |
| Ctrl+] / Ctrl+[ | Bring forward / send backward (add Shift for front / back) |

## Features

- **Devices:** hostname is required. IP is required for infrastructure and optional for IP phones, endpoints, cameras and printers (shown as "DHCP"). IP phones have SW and PC ports; the switch link carries a Voice VLAN and the PC link inherits the data VLAN. Switches, routers and firewalls have configurable ports (copper, SFP, SFP+, QSFP) with presets (an L2 switch takes one uplink module of up to 8 ports). Switches can be stacked, 2 to 8 identical members managed as one device: a ×N badge in both lenses, ports numbered by member, one faceplate per member.
- **Links:** each end attaches to a free port. Modes are Access, Trunk and Routed (L3). Routed links carry a subnet and an IP on each end, and are suggested automatically between layer 3 devices. Cable style is a project setting: Right-angle (default for new projects), Auto (right-angle bus from each switch down to its devices, curves above) or Curved. Any link can override it (shown as Custom).
- **Tunnels:** GRE, IPsec, DMVPN, VXLAN and WireGuard between routers, firewalls and L3 switches: point-to-point, hub-and-spoke or mesh, created in one step and saved as an overlay. Drawn as straight hollow tubes, ghosted in Physical. They use tunnel interfaces (Tunnel0, wg0, nve1), never a physical port. Adding a site creates only the missing tunnels. Each end can name the ISP cloud it rides on (the underlay). In Logical each tube shows its subnet and the IP at each end (last octets only when it is short); "Show tunnel IPs" in the project panel hides them. Tidy and looms ignore them.
  Tunnels between one pair run side by side; if the pair is also cabled, the cable keeps the middle.
- **Faceplates:** double-click a switch, router or firewall for a front-panel view built from its port settings: hover a port for the far end, click to select its link, color by VLAN or cable, with a port table below. View-only. A cloud opens its handoff list.
- **Colors:** defaults are pastel in both themes; any color can be changed, and colors saved in a project stay as they are. Logical colors links by VLAN (trunks blend their VLANs), routed links slate, WAN links gray. Physical colors by cable jacket (single-mode yellow, OM1/OM2 orange, OM3/OM4 aqua, OM5 lime). Any link can take a custom color, which shows as "Custom" in the legend.
- **ISP clouds** hold circuit details: provider, circuit ID, type, bandwidth, public IP block, handoff and support number. A cloud takes as many links as you give it (Handoff, Handoff 2, Handoff 3...), so one MPLS cloud can reach every branch.
- **Labels** pick the side of the icon that no link crosses. Drag one and it snaps back to the nearest side, or stays nearby on a short leash.
- **Pages:** a project can hold many pages, like sheets in a workbook. VLANs are shared; each page has its own devices, undo history and pan/zoom.
- **Looms:** bundle by hand (Ctrl+B), or turn on Auto-bundle in project settings. The end devices fold into a stacked card. Logical keeps it stacked; Physical fans it out on click. Looms only carry downlinks; uplinks and gear-to-gear cables are never bundled.
- **Legend:** bottom right, a column per 5 items (up to 4), minimizes to a small tab. It and the page tabs sit on the bottom edge.
- **Zones:** a tinted area with a name strip for a site, building or closet. Grab it by the strip or its edge; moving it moves the devices inside and any zones, shapes and notes that fit in it, so zones nest. Resize from any side or corner. Devices take their Location from the zones around them ("HQ / Building 2 / IDF-3") unless you type one. The button on a name strip collapses the zone to that strip (cables from outside end there); on a parent zone it folds all the zones inside at once. Tidy works zone by zone on a page with zones: each zone's own devices get the usual top-down tree, each zone inside it is a solid box, and the pieces stack in rows by role (what feeds the rest on top), side by side in uplink-port order, each row lined up under its uplinks. Zones never overlap, and nothing lands on a zone it isn't in or on a name strip. Gear outside every zone (ISP clouds, spines) sits above the zones it feeds. Anything inside a zone sits below its name strip; drag or resize a sub-zone past its parent's edge and the parent grows. Cables pass under name strips. A locked zone freezes everything inside it; collapse and expand still work.
- **Shapes and notes:** annotation shapes (outline color, fill none/tint/solid, dashed, caption) and free text notes (S/M/L, bold, left/center/right, text color, background none/tint/solid in any color) that grow to fit. Both select, move, group, lock, duplicate, undo and export like devices. On a page with zones, Tidy re-wraps a shape drawn around devices (a "Security edge" box) and moves other shapes and notes to the right of the zone they sit in (page-level ones go below the drawing).
- **Connectors:** annotation arrows between notes, shapes and devices (press C, click one, then the other). They follow their ends and look the same in Logical and Physical. Label, one, two or no arrowheads, solid or dotted, any color; a second arrow between the same two loops around underneath. Not cables: no ports or VLANs, and not in Records or CSV.
- **Groups and lock:** group closets or branches to move and duplicate them as one; lock finished parts so they can't be nudged or deleted.
- **Records:** VLANs, Devices (Network / End user / All) and Links sheets, synced with the diagram, exportable as CSV.
- **Background effects:** optional (twinkling stars and shooting stars on Dots, circuit pulses and sparks on Grid, copier sweep and ghost drafting on Blueprint). On in dark mode by default; paused while you move things, never exported, off with reduced motion.
- **Project card:** with nothing selected, the right-hand card has two tabs: Project (canvas, layout, looms, preferences) and VLANs.
- **Cursors and toolbar:** one cursor set across the whole app, [Bibata](https://github.com/ful1e5/Bibata_Cursor) with small tool badges, black on light and white on dark. The active tool's highlight paints in like a brush stroke.
- **Help:** press ? for searchable help on every feature. Pressed shortcuts show on screen (turn off in settings).
- **Files:** `.pby` project files are readable JSON. Older `.patchbay` files open too. The app also autosaves to the browser, so closing the tab loses nothing.
- **Paper layout:** each page is a Canvas (endless, default) or Paper. Paper lays a sheet (Letter, Legal, Tabloid, A4, A3, portrait or landscape) over the drawing, centered and scaled to fit; nothing in the drawing moves, and the dashed line is the print area. Type a scale, change size or turn (the sheet stays centered), or Fit to paper again.
- **Print / PDF (Ctrl+P, or Save > Export):** a preview that prints a Paper page's sheet as laid out, or fits a Canvas page to one sheet or splits it across several (numbered in the footer). Below 60% it warns that names print small and offers a bigger sheet or a split. Prints in light mode by default; patterns and effects never print. Pick "Save as PDF" as the printer for a PDF.
- **Ports:** end devices have two ports at most (AP = eth0 + Console, phone = SW + PC); servers and hypervisors four. Links to VMs are virtual: dashed, on the host's vSwitch ports, Virtual (vNIC) instead of a cable type.
- **Export (Save > Export):** Print / PDF, plus an SVG or PNG image of the current lens, with or without background.
- **Present (button beside Logical | Physical, F5 or Ctrl+Enter):** full screen, read-only, pages as slides. Arrows/PgUp/PgDn/Space change page, P switches lens, scroll zooms, drag pans, double-click in a zone flies in, 0 reframes. The toolbar hides until the pointer nears the left edge. X pointer (the starting tool: drag to move, click to spotlight), L laser, red or green (L again swaps), H highlighter (holds 4 s, fades over 2), T path trace (every shortest cabled route between two devices; not a routing lookup). Esc clears the spotlight, then the zoom, then exits.
- **Samples** in [`samples/`](../samples): `hq-stacks.pby` (three buildings, per-floor closets, stacked switches), `wan-tunnels.pby` (a DMVPN hub-and-spoke, an IPsec mesh and a closet with every faceplate), `network-core.pby` (infrastructure only), `big-campus.pby` (stress test), and three for zones and paper: `acme-multisite.pby` (nested zones on Tabloid and Letter sheets, a folded IDF, a locked branch, a canvas DC page), `branch-kit.pby` (A4 portrait branch with phones, notes and shapes, plus a floor plan) and `zone-stress.pby` (five levels of nesting, folds, a locked closet, a Legal sheet and a Letter sheet that is too small on purpose).

![Physical lens](images/physical.png)

![A switch faceplate](images/module-faceplate.png)

## Big pages

Past 150 devices on a page, Patchbay offers performance mode once per project. The switch also lives in the Project panel.

![The performance mode prompt on a 500-device page](performance-mode-prompt.png)
