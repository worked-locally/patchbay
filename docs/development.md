# Development

What went into Patchbay, and how to build it. [Back to the README](../README.md)

**Contents:** [Themes](#themes) · [Logo](#logo) · [Device icons](#device-icons) · [Cursors and toolbar](#cursors-and-toolbar) · [Faceplates and stacks](#faceplates-and-stacks) · [Logical and Physical](#logical-and-physical) · [Tunnels](#tunnels) · [Trace a cable](#trace-a-cable) · [Presentation laser](#presentation-laser) · [Big pages](#big-pages) · [Tutorials](#tutorials) · [Build and run](#build-and-run)

---

## Themes

Light (**Studio**) and dark (**Night Ops**), with pastel defaults for VLANs, zones and cables. The button at the top right switches them.

![Light theme](images/logical.jpg)

![Dark theme](images/dark.jpg)

---

## Logo

Four colored nodes on a navy hub with two zones over a dot grid. It has a light and a dark version, and less detail at small sizes.

<img src="../brand/png/patchbay-light-256.png" alt="Light logo" width="160">
<img src="../brand/png/patchbay-dark-256.png" alt="Dark logo" width="160">

---

## Device icons

Shape carries the category: circles route or broadcast, squircles are racked gear, dashed means virtual. The device drawer opens with **D**.

<img src="design/drawer.jpg" alt="Device drawer" width="520">

---

## Cursors and toolbar

One cursor set across the app, [Bibata](https://github.com/ful1e5/Bibata_Cursor) with small tool badges. The active tool's highlight paints in like a brush stroke.

![Cursor set](design/cursors.jpg)

---

## Faceplates and stacks

A stacked switch is one device with a ×N badge. Its faceplate shows each member with real port layouts and a port table.

![Faceplate of a stack of three](images/faceplate.jpg)

---

## Logical and Physical

The same diagram, two lenses. Physical shows ports and colors each cable by its type.

![Physical view](images/physical.jpg)

---

## Tunnels

GRE, IPsec, DMVPN, VXLAN and WireGuard are drawn as hollow tubes over the network, with their tunnel IPs.

![DMVPN hub and spoke](design/tunnels.jpg)

---

## Trace a cable

Press **F** and click a device or cable. Everything else dims, and a card lists the ports and VLANs.

![Trace tool](design/trace.jpg)

---

## Presentation laser

Full screen and read-only. The laser dot follows the mouse with a short, fading tail, in red or green.

![Laser pointer in presentation mode](images/presentation-laser.jpg)

---

## Big pages

Past 150 devices, Patchbay offers performance mode once per project.

![Performance mode prompt](images/performance-mode-prompt.png)

---

## Tutorials

On first open, a welcome box offers six short lessons. Each step lights up what to click and runs on a practice page.

![Tutorial welcome box](images/tutorial.jpg)

---

## Build and run

You need [Node.js](https://nodejs.org) 20.19 or newer.

```bash
npm install
npm run dev      # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run build` | Type-checks and builds a static site into `dist/` |
| `npm run build:single` | Type-checks and builds `release/patchbay.html`, the whole app in one file |
| `npm run build:site` | `dist/` plus a downloadable `dist/patchbay.html`, for hosting |
| `npm run preview` | Serves the built `dist/` folder |
| `npm test` | Runs the unit tests (routing, labels, colors, file format) |

### Project layout

```
src/
  model/      types, device catalog, theme palettes, icon set
  geometry/   link routing, label and tag placement (pure, tested)
  components/ canvas, toolbar, library, properties, legend, pages, table
  ui/         shortcut list and tooltips
  io/         save/open, autosave (IndexedDB), SVG/PNG export, print regions
  store.ts    app state and undo history (Zustand)
```

### Stack

TypeScript, React 19, Vite, Zustand, Vitest. The canvas is plain SVG, no diagram library, so connectors, labels and export match the design exactly.

### Releasing

Run `npm run build:single` and copy `release/patchbay.html` to `download/`.
