import { configDefaults, defineConfig } from 'vitest/config';
import { apiAliases } from './vitest.aliases';

export default defineConfig({
  resolve: {
    alias: apiAliases
  },
  test: {
    globals: true,
    environment: 'node',
    env: { SCORM_CONTENT_DOMAIN: 'content.test' },
    // These need a real Postgres; run them with `test:db` and TEST_DATABASE_URL.
    exclude: [...configDefaults.exclude, '**/__tests__/db/**'],
    globalSetup: ['./src/__tests__/global-setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', 'dist/']
    }
  }
});
