import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts', 'src/client.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  clean: true,
  outDir: 'dist',
  dts: true,
});
