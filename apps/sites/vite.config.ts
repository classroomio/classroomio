import { defineConfig, loadEnv } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig(({ mode }) => {
  const dashboardOrigin = loadEnv(mode, process.cwd(), 'SITES_DEV_').SITES_DEV_DASHBOARD_ORIGIN;

  return {
    plugins: [sveltekit()],
    server: {
      proxy: dashboardOrigin
        ? {
            '/proxy': { target: dashboardOrigin, changeOrigin: true },
            '/images': { target: dashboardOrigin, changeOrigin: true }
          }
        : undefined,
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
      include: ['src/**/*.test.ts'],
      server: { deps: { inline: [/mode-watcher/, /bits-ui/, /svelte-/, /@lucide\/svelte/, /tailwind-variants/] } }
    }
  };
});
