import 'dotenv/config';

import adapterNode from '@sveltejs/adapter-node';
import { getCspDomains } from './src/lib/utils/csp-domains.js';
import path from 'path';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

const IS_CLOUDFLARE = process.env.CI_ENVIRONMENT === 'cloudflare';

const adapterCloudflare = IS_CLOUDFLARE ? (await import('@sveltejs/adapter-cloudflare')).default : null;
const isSelfHosted = process.env.PUBLIC_IS_SELFHOSTED === 'true';
const isProduction = process.env.NODE_ENV === 'production';
const devConnectSrc = !isProduction ? ['ws:', 'wss:'] : [];
const devFrameSrc = !isProduction ? ['http://content.localhost:3004', 'http://content.localhost:3002'] : [];
const csp = getCspDomains(isSelfHosted, process.env.PUBLIC_SERVER_URL);
// The lesson video player bundle, its script JSON and its audio load from the video service.
const lessonVideoOrigins = (process.env.PUBLIC_LESSON_VIDEO_PLAYER_ORIGIN ?? '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: [vitePreprocess({})],
  kit: {
    version: {
      pollInterval: 60_000
    },
    // Default: Node server (Render, Docker). Opt into Cloudflare Pages only when CI_ENVIRONMENT=cloudflare.
    adapter: IS_CLOUDFLARE ? adapterCloudflare() : adapterNode(),
    alias: {
      $lib: path.resolve('./src/lib'),
      $features: path.resolve('./src/lib/features'),
      $mail: path.resolve('./src/mail'),
      '$src/tools': path.resolve('./node_modules/@cio/ui/src/tools/index.ts'),
      '$src/base/*': path.resolve('./node_modules/@cio/ui/src/base/*'),
      '@cio/ui': path.resolve('./node_modules/@cio/ui/src'),
      '@cio/ui/*': path.resolve('./node_modules/@cio/ui/src/*'),
      '@cio/api': path.resolve('./node_modules/@cio/api/dist'),
      '@cio/api/*': path.resolve('./node_modules/@cio/api/dist/*'),
      '@cio/db/types': path.resolve('./node_modules/@cio/db/src/types.ts')
    },
    csp: {
      mode: 'auto',
      directives: {
        'default-src': ['self'],
        'script-src': ['self', ...csp.scriptSrc, ...lessonVideoOrigins, 'unsafe-hashes', 'unsafe-eval'],
        'style-src': ['self', 'unsafe-inline', ...csp.styleSrc],
        'style-src-elem': ['self', 'unsafe-inline', ...csp.styleSrc],
        // data: covers inlined woff2 (e.g. PDF.js / icon fonts); file fonts use 'self'
        'font-src': ['self', 'data:', ...csp.fontSrc],
        'img-src': ['self', 'data:', ...csp.mediaSrc, ...lessonVideoOrigins, 'blob:', 'http://localhost:9000'],
        'media-src': [
          'self',
          ...csp.mediaSrc,
          ...lessonVideoOrigins,
          'data:',
          'blob:',
          'http://localhost:9000',
          ...(csp.apiOrigin ? [csp.apiOrigin] : [])
        ],
        'frame-src': ['self', ...csp.frameSrc, ...lessonVideoOrigins, ...devFrameSrc],
        'connect-src': [
          'self',
          'blob:',
          ...devConnectSrc,
          'http://localhost:3002',
          'http://localhost:9000',
          ...(csp.apiOrigin ? [csp.apiOrigin] : []),
          ...csp.connectSrc,
          ...lessonVideoOrigins
        ],
        'worker-src': ['self', 'blob:'],
        'object-src': ['none'],
        'base-uri': ['self'],
        'form-action': ['self'],
        // 'self' allows same-origin iframes (e.g. widget preview at /widget-preview). 'none' blocks all embedding.
        'frame-ancestors': ['self'],
        'upgrade-insecure-requests': isProduction
      },
      reportOnly: {
        'default-src': ['self'],
        'script-src': ['self', ...csp.scriptSrc, ...lessonVideoOrigins, 'unsafe-hashes', 'unsafe-eval'],
        'style-src': ['self', 'unsafe-inline', ...csp.styleSrc],
        'style-src-elem': ['self', 'unsafe-inline', ...csp.styleSrc],
        'font-src': ['self', 'data:', ...csp.fontSrc],
        'img-src': ['self', 'data:', ...csp.mediaSrc, ...lessonVideoOrigins, 'blob:', 'http://localhost:9000'],
        'media-src': [
          'self',
          ...csp.mediaSrc,
          ...lessonVideoOrigins,
          'data:',
          'blob:',
          'http://localhost:9000',
          ...(csp.apiOrigin ? [csp.apiOrigin] : [])
        ],
        'frame-src': ['self', ...csp.frameSrc, ...lessonVideoOrigins, ...devFrameSrc],
        'connect-src': [
          'self',
          'blob:',
          ...devConnectSrc,
          'http://localhost:3002',
          'http://localhost:9000',
          ...(csp.apiOrigin ? [csp.apiOrigin] : []),
          ...csp.connectSrc,
          ...lessonVideoOrigins
        ],
        'worker-src': ['self', 'blob:'],
        'object-src': ['none'],
        'base-uri': ['self'],
        'form-action': ['self'],
        'frame-ancestors': ['self'],
        'report-uri': ['/csp-report']
      }
    }
  }
};

export default config;
