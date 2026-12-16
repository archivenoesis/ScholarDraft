import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import { createHash } from 'node:crypto';
import engine from './engine.json' with {type:'json'};
import spec from './src/research/deep-manifest.json' with {type:'json'};
import { downloadModel } from './electron/deep-model.cjs';

export default defineConfig(({ mode }) => {
  const archive = path.resolve('release/models', spec.filename);
  const resource = '/models/' + spec.filename;
  return {
    // A static preview may serve dist/ inside the workspace or a subdirectory.
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'research-development-download',
        configureServer(server) {
          server.middlewares.use(resource, async (req,res,next) => {
            if (req.method !== 'GET') return next();
            try {
              if (!fs.existsSync(archive)) {
                const bytes = await downloadModel(AbortSignal.timeout(600000));
                fs.mkdirSync(path.dirname(archive), {recursive:true});
                fs.writeFileSync(archive,new Uint8Array(bytes));
              }
              res.setHeader('Content-Type','application/zip');
              fs.createReadStream(archive).on('error',next).pipe(res);
            } catch (e) {next(e);}
          });
        },
      },
      // Web deployments host separate, on-demand downloads. Desktop users
      // can download or import the same files completely offline.
      {
        name: 'optional-research-model',
        apply: 'build',
        enforce: 'post',
        writeBundle(options) {
          if(mode==='desktop'||!options.dir||!fs.existsSync(archive))return;
          if(createHash('sha256').update(fs.readFileSync(archive)).digest('hex')!==spec.sha256){
            this.warn('Skipping unverified optional Deep package');
            return;
          }
          const models=path.resolve(options.dir,'models');
          fs.mkdirSync(models,{recursive:true});
          fs.copyFileSync(archive,path.join(models,spec.filename));
        },
        generateBundle(_, bundle) {
          // The inference worker sets wasmBinary from the verified package.
          // Vite also emits ORT's unused default fallback URL as a 15 MB asset.
          for (const file of Object.keys(bundle)) {
            if (/^assets\/ort-wasm-simd-threaded-[\w-]+\.wasm$/.test(file)) delete bundle[file];
          }
          const fileName = 'models/'+engine.standard.name;
          if (mode !== 'desktop' && fs.existsSync(fileName)) {
            this.emitFile({ type: 'asset', fileName, source: fs.readFileSync(fileName) });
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
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      alias: {
        '@': import.meta.dirname,
      },
    },
    optimizeDeps: {
      // A late dependency discovery can reload the editor mid-scan in dev.
      include: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime',
        '@huggingface/tokenizers', 'fflate', 'onnxruntime-web/wasm'],
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
