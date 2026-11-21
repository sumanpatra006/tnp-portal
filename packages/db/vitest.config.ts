import { defineConfig } from 'vitest/config';

// These tests use a real database; the first one also pays for the connection, which can pass
// the 5-second default while the other packages' tests run alongside.
export default defineConfig({
  test: { testTimeout: 15_000, hookTimeout: 30_000 },
});
