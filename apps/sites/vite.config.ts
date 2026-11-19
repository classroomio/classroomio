import { defineConfig } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
  plugins: [sveltekit()],
  server: {
    fs: {
      allow: ['..', '../../packages']
    },
    watch: {
      ignored: ['**/node_modules/!(@cio)/**', '**/.git/**']
    }
  },
  build: {
    sourcemap: true,
    target: 'es2020'
  },
  ssr: {
    noExternal: ['svelte-toolbelt', 'svelte-motion', 'svelte-inview', 'bits-ui']
  },
  optimizeDeps: {
    exclude: ['@cio/ui', '@cio/utils']
  },
  test: {
    include: ['src/**/*.test.ts']
  }
});
