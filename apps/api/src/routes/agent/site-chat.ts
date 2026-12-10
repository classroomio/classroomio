import { zValidator } from '@hono/zod-validator';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { handleError } from '@api/utils/errors';
import { ZAgentSiteChatBody } from '@cio/utils/validation/agent';
import { streamSiteAssistantChat } from '@api/services/agent/site-assistant';

/**
 * The Site Builder assistant. Org admins only, like every Site Builder route: its tools edit the site's working copy.
 */
export const agentSiteChatRouter = new Hono().post(
  '/site-chat',
  authMiddleware,
  orgAdminMiddleware,
  zValidator('json', ZAgentSiteChatBody),
  async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;

      return await streamSiteAssistantChat(orgId, c.get('user')!.id, c.req.valid('json'));
    } catch (error) {
      return handleError(c, error, 'Failed to process site assistant message');
    }
  }
);
