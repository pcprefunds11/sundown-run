import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Relative paths, so the build works at any address (GitHub Pages serves it from /<repo>/).
// VITE_SOLO=1 builds one self-contained HTML file without online play.
const solo = !!process.env.VITE_SOLO;
export default defineConfig({
  base: './',
  plugins: solo ? [viteSingleFile()] : [],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, outDir: solo ? 'dist-single' : 'dist' },
});
