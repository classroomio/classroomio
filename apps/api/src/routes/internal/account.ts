import { Hono } from '@api/utils/hono';
import { apiKeyMiddleware } from '@api/middlewares/api-key';
import { handleError } from '@api/utils/errors';
import { runOrganizationGraceCheck } from '@api/services/account';

export const internalAccountRouter = new Hono().post('/organization-grace', apiKeyMiddleware, async (c) => {
  try {
    const data = await runOrganizationGraceCheck();
    return c.json({ success: true, data }, 200);
  } catch (error) {
    return handleError(c, error, 'Failed to run organization grace check');
  }
});
