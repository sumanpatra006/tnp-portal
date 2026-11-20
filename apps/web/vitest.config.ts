import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // Same `@/` alias as tsconfig.json.
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // e2e/ is Playwright's; Vitest would otherwise pick up its *.spec.ts files.
  test: { exclude: [...configDefaults.exclude, 'e2e/**'] },
});
