import 'dotenv/config';

import { defineConfig } from 'drizzle-kit';

import { withZapierClientSetting } from './src/utils/zapier-client-setting';

export default defineConfig({
  schema: './src/schema.ts',
  out: './src/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: withZapierClientSetting(process.env.DATABASE_URL!, process.env.ZAPIER_OAUTH_CLIENT_ID)
  }
});
