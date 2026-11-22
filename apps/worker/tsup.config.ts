import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  // @tnp/ui ships TypeScript source (the resume template), so it is bundled in.
  noExternal: ['@tnp/ui'],
});
