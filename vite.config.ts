import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
export default defineConfig(({ mode }) => {
  const desktop = mode === 'desktop';
  return {
    // A static preview may serve dist/ inside the workspace or a subdirectory.
    base: './',
    assetsInclude: ['**/*.sdmodel'],
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'desktop-only-checks',
        enforce: 'post',
        buildStart() {
          if (desktop) this.addWatchFile(path.resolve('engine.json'));
        },
        load(id) {
          if (!desktop && /\/(?:components\/Research(?:Panel|Results)\.tsx|research\/(?:offline\.mjs|install\.ts|deep\.ts|neural\.ts)|models\/.*\.sdmodel)(?:\?|$)/.test(id.replaceAll('\\','/'))) {
            this.error('Browser build attempted to load a desktop AI module');
          }
        },
        generateBundle(_, bundle) {
          for (const file of Object.keys(bundle)) {
            // ORT is loaded from the optional verified Deep package.
            if (/^assets\/ort-wasm-simd-threaded-[\w-]+\.wasm$/.test(file)) delete bundle[file];
            if (/\.(?:sdmodel|onnx|zip|map)$|^models\//i.test(file)) this.error('Unexpected file in application bundle: '+file);
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, desktop ? 'dist-desktop' : 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: { outDir: desktop ? 'dist-desktop' : 'dist', sourcemap: false },
    resolve: {
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      alias: {
        '@': import.meta.dirname,
      },
    },
    optimizeDeps: {
      // A late dependency discovery can reload the editor mid-scan in dev.
      include: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime',
        'fflate','@tiptap/pm/gapcursor'],
    },
    server: {
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/dist-desktop/**', '**/models/**', '**/release/**', '**/coverage/**', '**/output/**', '**/offline.mjs*', '**/*.sdmodel'] },
      host: '127.0.0.1',
      port: 3000,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
