import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

const read = (path: string) => readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8');
const LICENSES = ['Bibata-GPL-3.0.txt', 'Inter-OFL.txt', 'JetBrainsMono-OFL.txt'];

/** Fold the whole build into one patchbay.html that runs from a double-click: no server, no other files. */
export function singleFile(): Plugin {
  return {
    name: 'patchbay-single-file',
    enforce: 'post',
    generateBundle(_, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') this.error('index.html is missing from the build.');
      let js = '', css = '';
      for (const [name, out] of Object.entries(bundle)) {
        if (name === 'index.html') continue;
        if (out.type === 'chunk') js += out.code;
        else if (name.endsWith('.css')) css += out.source;
        else this.error(`${name} would be left outside the single file.`);
        delete bundle[name];
      }
      const icon = `data:image/svg+xml,${encodeURIComponent(read('favicon.svg'))}`;
      // A closing tag inside the code would end the block early.
      const safe = (s: string) => s.replace(/<\/(script|style)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
      const notices = LICENSES.map((f) => `<script type="text/plain" data-license="${f}">\n${safe(read(`licenses/${f}`))}</script>`).join('\n');
      // Replacements are functions so that "$&" and friends in the code are taken literally.
      page.fileName = 'patchbay.html';
      page.source = String(page.source)
        .replace(/\s*<script type="module"[^>]*><\/script>/, '')
        .replace(/\s*<link rel="stylesheet"[^>]*>/, '')
        .replace('./favicon.svg', () => icon)
        .replace('</head>', () => `  <style>${safe(css)}</style>\n  </head>`)
        .replace('</body>', () => `  <script type="module">${safe(js)}</script>\n${notices}\n  </body>`);
    },
  };
}
