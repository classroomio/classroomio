import { defineWorkspace } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { testAlias } from './vitest.shared';

export default defineWorkspace([
  {
    plugins: [svelte()],
    resolve: {
      alias: testAlias
    },
    test: {
      name: 'unit',
      globals: true,
      environment: 'node',
      include: ['src/**/*.test.ts'],
      exclude: ['src/**/*.component.test.ts']
    }
  },
  {
    plugins: [svelte()],
    resolve: {
      conditions: ['browser'],
      alias: testAlias
    },
    test: {
      name: 'components',
      globals: true,
      environment: 'jsdom',
      include: ['src/**/*.component.test.ts']
    }
  }
]);
