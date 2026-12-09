import 'dotenv/config';

import adapterNode from '@sveltejs/adapter-node';
import path from 'path';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { getCspDomains } from '../dashboard/src/lib/utils/csp-domains.js';

const isSelfHosted = process.env.PUBLIC_IS_SELFHOSTED === 'true';
const isProduction = process.env.NODE_ENV === 'production';
const devConnectSrc = !isProduction ? ['ws:', 'wss:'] : [];
const csp = getCspDomains(isSelfHosted, process.env.PUBLIC_SERVER_URL);
const themeFontStyleSrc = 'https://fonts.googleapis.com';
const themeFontSrc = 'https://fonts.gstatic.com';
const siteEmbedFrameSrc = [
  'https://cal.com',
  'https://app.cal.com',
  'https://calendly.com',
  'https://*.calendly.com',
  'https://www.linkedin.com',
  'https://tally.so',
  'https://form.typeform.com',
  'https://*.typeform.com',
  'https://www.loom.com',
  'https://fast.wistia.net',
  'https://open.spotify.com'
];

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: [vitePreprocess({})],
  kit: {
    appDir: '_site/app',
    adapter: adapterNode(),
    version: { pollInterval: 0 },
    alias: {
      '$src/tools': path.resolve('./node_modules/@cio/ui/src/tools/index.ts'),
      '@cio/ui': path.resolve('./node_modules/@cio/ui/src'),
      '@cio/ui/*': path.resolve('./node_modules/@cio/ui/src/*')
    },
    csp: {
      mode: 'auto',
      directives: {
        'default-src': ['self'],
        'script-src': ['self', ...csp.scriptSrc],
        'style-src': ['self', 'unsafe-inline', themeFontStyleSrc, ...csp.styleSrc],
        'style-src-elem': ['self', 'unsafe-inline', themeFontStyleSrc, ...csp.styleSrc],
        'font-src': ['self', 'data:', themeFontSrc, ...csp.fontSrc],
        'img-src': ['self', 'data:', 'blob:', ...csp.mediaSrc, 'http://localhost:9000'],
        'media-src': ['self', 'data:', 'blob:', ...csp.mediaSrc, 'http://localhost:9000'],
        'frame-src': ['self', ...csp.frameSrc, ...siteEmbedFrameSrc],
        'connect-src': ['self', ...devConnectSrc],
        'worker-src': ['self', 'blob:'],
        'object-src': ['none'],
        'base-uri': ['self'],
        'form-action': ['self']
      }
    }
  }
};

export default config;
