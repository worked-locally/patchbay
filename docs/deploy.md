# Hosting an online copy

Patchbay is a static site. This repo deploys to a Cloudflare Worker with static assets, built from every push to `main`.

## First-time setup

1. Cloudflare dashboard → Workers & Pages → Create → Import a repository → pick `patchbay`.
2. Build command `npm run build:site`, deploy command `npx wrangler deploy`.
3. Worker → Settings → Domains & Routes → add your custom domain (this project uses `patchbay.winsquare.dev`).

The build also puts the single-file app at `/patchbay.html`, so visitors can download it.

## Where your diagrams live

Nothing is uploaded. The app runs in your browser; diagrams stay in that browser's autosave and in the `.pby` files you save. The online copy and a downloaded `patchbay.html` keep separate autosaves, so move work between them with `.pby` files.
