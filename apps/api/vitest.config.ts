import { defineConfig } from 'vitest/config';

// Integration tests hash passwords with Argon2 and use a real database, which can pass the
// 5-second default on a busy machine.
export default defineConfig({
  test: { testTimeout: 15_000, hookTimeout: 30_000 },
});
