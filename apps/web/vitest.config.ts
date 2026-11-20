import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // e2e/ is Playwright's; Vitest would otherwise pick up its *.spec.ts files.
  test: { exclude: [...configDefaults.exclude, 'e2e/**'] },
});
