import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'rename-pages-html-to-index',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const outDir = path.resolve(__dirname, 'dist-pages');
          const pagesHtml = path.join(outDir, 'pages.html');
          const indexHtml = path.join(outDir, 'index.html');
          if (fs.existsSync(pagesHtml)) {
            fs.renameSync(pagesHtml, indexHtml);
          }
        },
      },
    ],
    build: {
      outDir: 'dist-pages',
      emptyOutDir: true,
      rollupOptions: {
        input: path.resolve(__dirname, 'pages.html'),
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
  };
});
