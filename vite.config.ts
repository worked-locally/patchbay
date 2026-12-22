import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { singleFile } from './scripts/singlefile';

// `--mode single` builds one double-clickable patchbay.html into release/.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'single' ? [singleFile()] : [])],
  base: './',
  ...(mode === 'single' ? { publicDir: false as const, build: { outDir: 'release', chunkSizeWarningLimit: 2000 } } : {}),
}));
