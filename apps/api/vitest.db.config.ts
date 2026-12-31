import { defineConfig } from 'vitest/config';
import { apiAliases } from './vitest.aliases';

// Integration tests that need a real Postgres database. Run with TEST_DATABASE_URL set
// (see `apps/api/package.json` → `test:db`); the regular `test` config excludes this folder.
export default defineConfig({
  resolve: {
    alias: apiAliases
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/__tests__/db/**/*.db.test.ts'],
    setupFiles: ['src/__tests__/db/setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000
  }
});
