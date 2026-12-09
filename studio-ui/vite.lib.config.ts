import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, normalizePath } from 'vite';

const entry = fileURLToPath(new URL('./src/entry.ts', import.meta.url));

export default defineConfig({
  plugins: [
    {
      name: 'studio-library-css',
      transform: (code, id) => (id === normalizePath(entry) ? `import './studio.css';\n${code}` : undefined),
    },
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@lines-db/studio/client': fileURLToPath(new URL('../studio/src/client.ts', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: '../studio/ui-lib',
    emptyOutDir: true,
    lib: { entry, formats: ['es'], fileName: 'index' },
    rolldownOptions: {
      // Left to the host, which has one React and one copy of the client
      external: ['react', 'react-dom', 'react/jsx-runtime', '@lines-db/studio/client'],
    },
  },
});
