import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  root: fileURLToPath(new URL('./src/client/', import.meta.url)),
  plugins: [react()],
  base: mode === 'pages' ? './' : '/',
  build: {
    outDir: fileURLToPath(new URL(mode === 'pages' ? './dist/pages/' : './dist/client/', import.meta.url)),
    emptyOutDir: true,
  },
  server: {
    host: '127.0.0.1',
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:' + (process.env.PORT ?? 3000) },
  },
}));
