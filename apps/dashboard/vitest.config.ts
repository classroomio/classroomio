import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { testAlias } from './vitest.shared';

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    alias: testAlias
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['src/**/*.component.test.ts']
  }
});
