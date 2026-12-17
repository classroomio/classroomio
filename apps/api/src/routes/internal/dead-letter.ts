import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';

import { Hono } from '@api/utils/hono';
import { apiKeyMiddleware } from '@api/middlewares/api-key';
import { handleError } from '@api/utils/errors';
import { listPendingDeadLetterJobs, replayDeadLetterJobService } from '@cio/core/services/jobs/dead-letter-replay';

const ZListDeadLetterQuery = z.object({
  domain: z.string().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100)
});

const ZReplayParam = z.object({ id: z.string().uuid() });

export const internalDeadLetterRouter = new Hono()
  .get('/', apiKeyMiddleware, zValidator('query', ZListDeadLetterQuery), async (c) => {
    try {
      const data = await listPendingDeadLetterJobs(c.req.valid('query'));

      return c.json({ success: true, data });
    } catch (error) {
      return handleError(c, error, 'Failed to list dead-letter jobs');
    }
  })
  .post('/:id/replay', apiKeyMiddleware, zValidator('param', ZReplayParam), async (c) => {
    try {
      const { id } = c.req.valid('param');
      const data = await replayDeadLetterJobService(id);

      return c.json({ success: true, data });
    } catch (error) {
      return handleError(c, error, 'Failed to replay dead-letter job');
    }
  });
