# Development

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

## Project layout

```
src/
  model/      types, device catalog, theme palettes, icon set
  geometry/   link routing, label and tag placement (pure, tested)
  components/ canvas, toolbar, library, properties, legend, pages, table
  ui/         shortcut list and tooltips
  io/         save/open, autosave (IndexedDB), SVG/PNG export, print regions
  store.ts    app state and undo history (Zustand)
```

## Stack

TypeScript, React 19, Vite, Zustand, Vitest. The canvas is plain SVG, no diagram library, so connectors, labels and export match the design exactly.

## Releasing

Run `npm run build:single` and copy `release/patchbay.html` to `download/`.
