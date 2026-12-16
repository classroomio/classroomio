import { ZIntegrityEngineCallback } from '@cio/utils/validation/integrity';

import { Hono } from '@api/utils/hono';
import { applyIntegrityCallback } from '@api/services/integrity/callback';
import { handleError } from '@api/utils/errors';
import { integrityJobMiddleware } from '@api/middlewares/integrity-job';
import { zValidator } from '@hono/zod-validator';

/**
 * Callback surface for the integrity engine. The engine holds no database or storage credentials and
 * reaches ClassroomIO only here, with a job token that names one check run. Nothing here takes a check
 * or organization id from the request.
 */
export const internalIntegrityRouter = new Hono()
  .use('*', integrityJobMiddleware)
  .post('/checks/result', zValidator('json', ZIntegrityEngineCallback), async (c) => {
    try {
      const job = c.get('integrityJob')!;
      const orgId = c.get('orgId')!;
      const result = await applyIntegrityCallback(job.checkId, orgId, job.runId, c.req.valid('json'));

      return c.json({ success: true, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to record integrity result');
    }
  });
