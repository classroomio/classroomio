import 'dotenv/config';
import './instrument';
import * as Sentry from '@sentry/node';

import { API_PORT } from '@api/constants';
import { app } from '@api/app';
import { configureOpenAPI } from '@api/utils/openapi';
import { connectRedis } from '@cio/core/utils/redis/redis';
import { env } from '@cio/core/config/env';
import { preloadVerifiedCustomDomainOriginsRegistry } from '@api/utils/origins';
import { registerProcessErrorGuards } from '@api/process-error-guards';
import { serve } from '@hono/node-server';
import { startActivityCompletionSideEffectSweeper } from '@api/services/activity/activity-completion';
import { startDeletedLessonVideoSweeper } from '@api/services/lesson-video/change';
import { showRoutes } from 'hono/dev';

registerProcessErrorGuards();

const MAX_PRELOAD_RETRIES = 5;
const PRELOAD_RETRY_DELAY_MS = 30_000;

async function preloadVerifiedOriginsWithRetry(attempt = 0): Promise<void> {
  try {
    await preloadVerifiedCustomDomainOriginsRegistry();
    console.log('Verified custom domain origins preloaded');
  } catch (error) {
    console.error('Failed to preload verified custom domain origins:', error);
    Sentry.captureException(error);

    if (attempt >= MAX_PRELOAD_RETRIES) {
      console.error('Exhausted verified custom domain origins preload retries');
      return;
    }

    setTimeout(() => {
      void preloadVerifiedOriginsWithRetry(attempt + 1);
    }, PRELOAD_RETRY_DELAY_MS).unref();
  }
}

// Start server
async function startServer() {
  console.log('Starting server on port:', API_PORT);

  // Connect to Redis (non-blocking: API starts even if Redis fails)
  await connectRedis();

  void preloadVerifiedOriginsWithRetry();

  serve({ fetch: app.fetch, port: API_PORT });
  startActivityCompletionSideEffectSweeper();
  startDeletedLessonVideoSweeper();

  if (env.NODE_ENV !== 'production') {
    showRoutes(app, { colorize: true });
  }
}

configureOpenAPI(app);

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  if (error instanceof Error && error.stack) {
    console.error(error.stack);
  }
  process.exit(1);
});
