# Patchbay

A lean, network-topology-only drawing app for network admins and engineers. One diagram, two lenses: **Logical** (VLANs, routed links, IPs) and **Physical** (ports, cable types, fiber jacket colors). Smooth gradient connectors, magnetic labels, local files only.

Version **1.0.0** · [Changelog](CHANGELOG.md)

![Logical lens](docs/images/logical.png)

## Use it

- **Online:** [patchbay.winsquare.dev](https://patchbay.winsquare.dev)
- **Offline:** get [download/patchbay.html](download/patchbay.html) (use the download button at the top right of that page) and double-click it. No install, server or internet. The same file is at [patchbay.winsquare.dev/patchbay.html](https://patchbay.winsquare.dev/patchbay.html).

Nothing you draw is uploaded.

Save with Ctrl+S (`.pby` files). The browser also autosaves. Try the example projects in [`samples/`](samples).

## Docs

- [User guide](docs/user-guide.md): every tool, key and feature
- [Development](docs/development.md): run, test and build
- [Hosting](docs/deploy.md): run your own online copy

## Not yet

Server faceplates (a rear view), a title block for paper pages, the iPad touch pass (1.1) and collapsing a group to one icon.

## Credits

Cursor shapes: [Bibata Cursor](https://github.com/ful1e5/Bibata_Cursor) by Abdulkaiz Khatri (ful1e5), licensed GPL-3.0 (copy in `public/licenses/Bibata-GPL-3.0.txt`). Patchbay changes: inlined in `src/ui/bibata.ts`, scaled, the crosshair dot's shadow removed, tool badges added.

Fonts: Inter and JetBrains Mono, SIL Open Font License (copies in `public/licenses/`).

## License

Copyright (C) 2026 Worked-Locally. Licensed under [GPL-3.0](LICENSE).
