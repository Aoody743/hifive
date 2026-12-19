import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import mathjaxPackage from 'mathjax-full/package.json' with { type: 'json' };
import { defineConfig } from 'vite';

const backend = process.env.HFI_DEV_BACKEND || 'http://127.0.0.1:8787';
const mathjaxDefines = { PACKAGE_VERSION: JSON.stringify(mathjaxPackage.version) };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // MathJax's source modules require their version at bundle time in browsers.
  define: mathjaxDefines,
  optimizeDeps: { rolldownOptions: { transform: { define: mathjaxDefines } } },
  build: {
    rollupOptions: {
      output: {
        assetFileNames: asset => asset.name?.endsWith('pdf.worker.min.mjs')
          ? 'assets/[name]-[hash].js'
          : 'assets/[name]-[hash][extname]',
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: backend,
        changeOrigin: true,
      },
      '/v1': {
        target: backend,
        changeOrigin: true,
      },
      '/healthz': {
        target: backend,
        changeOrigin: true,
      },
    },
  },
});
