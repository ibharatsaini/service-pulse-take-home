import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: fileURLToPath(new URL('./src/client/', import.meta.url)),
  plugins: [react()],
  build: { outDir: fileURLToPath(new URL('./dist/client/', import.meta.url)), emptyOutDir: true },
  server: {
    host: '127.0.0.1',
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:' + (process.env.PORT ?? 3000) },
  },
});
