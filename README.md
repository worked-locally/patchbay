<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/png/patchbay-dark-256.png">
    <img src="brand/png/patchbay-light-256.png" alt="Patchbay logo" width="128">
  </picture>
</p>

<h1 align="center">Patchbay</h1>

<p align="center"><em>Network diagrams, and only network diagrams, with connectors that flow.</em></p>

<p align="center"><strong>Version 1.1.0</strong> · React + TypeScript · Single offline HTML file · GPL-3.0</p>

<p align="center">
  <a href="#screenshots">Screenshots</a> ·
  <a href="#get-patchbay">Get Patchbay</a> ·
  <a href="#features">Features</a> ·
  <a href="#docs">Docs</a> ·
  <a href="docs/development.md">Development</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="#credits">Credits</a>
</p>

---

## Screenshots

**Logical view**: VLANs, routed links and IPs.

![Logical view](docs/images/logical.jpg)

**Faceplate**: double-click a switch, router or firewall.

![Switch stack faceplate](docs/images/faceplate.jpg)

**Presentation mode** with the laser pointer.

![Presentation mode with the laser pointer](docs/images/presentation-laser.jpg)

<table>
  <tr>
    <td align="center" width="50%"><a href="docs/images/physical.jpg"><img src="docs/images/physical.jpg" alt="Physical view"></a><br><sub>Physical view: ports and cable types</sub></td>
    <td align="center" width="50%"><a href="docs/images/dark.jpg"><img src="docs/images/dark.jpg" alt="Dark theme"></a><br><sub>Dark theme</sub></td>
  </tr>
</table>

---

## Get Patchbay

- **Online:** [patchbay.winsquare.dev](https://patchbay.winsquare.dev)
- **Offline:** get [download/patchbay.html](download/patchbay.html) (download button at the top right of that page) and double-click it. No install, server or internet.

Save with Ctrl+S as `.pby` files. The browser also autosaves. Nothing you draw is uploaded. Example projects are in [`samples/`](samples).

---

## Features

- **Two lenses** on one diagram: Logical (VLANs, subnets, IPs) and Physical (ports, cables, fiber colors).
- **Real switch detail:** stacks, uplink modules and faceplates.
- **Tunnels:** GRE, IPsec, DMVPN, VXLAN and WireGuard.
- **Zones** for sites, buildings and closets, with one-key Tidy.
- **Presentation mode** with laser, highlighter and path trace.
- **Tutorials:** six hands-on lessons on first open, and again from Help.
- **Records and export:** device and link tables to CSV, drawings to PDF, SVG or PNG.

Not yet: server faceplates (a rear view), a title block for paper pages, the iPad touch pass and collapsing a group to one icon.

---

## Docs

| Document | What's in it |
|---|---|
| [User guide](docs/user-guide.md) | Every tool, key and feature |
| [Development](docs/development.md) | How it looks and works, build and test |
| [Hosting](docs/deploy.md) | Run your own online copy |
| [Changelog](CHANGELOG.md) | What changed in each version |

---

## Credits

Cursor shapes: [Bibata Cursor](https://github.com/ful1e5/Bibata_Cursor) by Abdulkaiz Khatri (ful1e5), licensed GPL-3.0 (copy in `public/licenses/Bibata-GPL-3.0.txt`). Patchbay changes: inlined in `src/ui/bibata.ts`, scaled, the crosshair dot's shadow removed, tool badges added.

Fonts: Inter and JetBrains Mono, SIL Open Font License (copies in `public/licenses/`).

## License

Copyright (C) 2026 Worked-Locally. Licensed under [GPL-3.0](LICENSE).
