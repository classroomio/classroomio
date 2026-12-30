import { Context, Next } from 'hono';

import { IS_DIG_DEEPER_ENABLED } from '@cio/utils/constants/lesson-video';

/** Answers like a path that does not exist while Dig deeper is switched off. */
export const digDeeperMiddleware = async (c: Context, next: Next) => {
  if (!IS_DIG_DEEPER_ENABLED) return c.notFound();

  await next();
};
