import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    alias: [
      // The `sveltekit()` vite plugin is not active under vitest, so kit aliases are declared here.
      { find: '$lib', replacement: path.resolve(currentDir, 'src/lib') },
      { find: '$features', replacement: path.resolve(currentDir, 'src/lib/features') },
      { find: '$mail', replacement: path.resolve(currentDir, 'src/mail') },
      { find: '$app/state', replacement: path.resolve(currentDir, 'src/test/app-state.ts') },
      { find: '$app/paths', replacement: path.resolve(currentDir, 'src/test/app-paths.ts') },
      { find: /^@cio\/ui$/, replacement: path.resolve(currentDir, '../../packages/ui/src') },
      {
        find: /^@cio\/ui\/(.*)$/,
        replacement: `${path.resolve(currentDir, '../../packages/ui/src')}/$1`
      },
      {
        find: /^@cio\/question-types$/,
        replacement: path.resolve(currentDir, '../../packages/question-types/src/index.ts')
      },
      {
        find: /^@cio\/question-types\/(.*)$/,
        replacement: `${path.resolve(currentDir, '../../packages/question-types/src')}/$1`
      },
      { find: /^@cio\/utils$/, replacement: path.resolve(currentDir, '../../packages/utils/src/index.ts') },
      { find: /^@cio\/utils\/(.*)$/, replacement: `${path.resolve(currentDir, '../../packages/utils/src')}/$1` },
      {
        find: /^@cio\/ai-assistant\/(.*)$/,
        replacement: `${path.resolve(currentDir, '../../packages/ai-assistant/src')}/$1`
      },
      {
        find: /^@cio\/certificates$/,
        replacement: path.resolve(currentDir, '../../packages/certificates/src/index.ts')
      },
      {
        find: /^@cio\/certificates\/(.*)$/,
        replacement: `${path.resolve(currentDir, '../../packages/certificates/src')}/$1`
      }
    ]
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
});
