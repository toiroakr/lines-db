import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@lines-db/studio/client': fileURLToPath(new URL('../studio/src/client.ts', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: '../studio/ui-lib',
    emptyOutDir: true,
    lib: { entry: fileURLToPath(new URL('./src/entry.ts', import.meta.url)), formats: ['es'], fileName: 'index' },
    rolldownOptions: {
      // Left to the host, which has one React and one copy of the client
      external: ['react', 'react-dom', 'react/jsx-runtime', '@lines-db/studio/client'],
    },
  },
});
