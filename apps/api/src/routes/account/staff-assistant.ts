import type { UIMessage } from 'ai';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { orgTeamMemberMiddleware } from '@api/middlewares/org-team-member';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { streamStaffAssistantReply } from '@api/services/account/staff-assistant';
import { handleError } from '@api/utils/errors';
import { extractClientIp } from '@api/utils/redis/key-generators';
import { ZStaffAssistantChatBody } from '@cio/utils/validation/account';
import { zValidator } from '@hono/zod-validator';

const staffAssistantRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 20,
  message: 'Too many messages. Please try again in a minute.',
  keyGenerator: (c) => `staff_assistant:${c.get('user')?.id ?? extractClientIp(c)}`
});

export const accountStaffAssistantRouter = new Hono()
  /**
   * POST /account/staff-assistant/chat
   * Streams an answer from the staff assistant as an AI SDK UI message stream. Admins get organization-wide data,
   * tutors get the courses they teach.
   */
  .post(
    '/staff-assistant/chat',
    authMiddleware,
    orgTeamMemberMiddleware,
    staffAssistantRateLimit,
    zValidator('json', ZStaffAssistantChatBody),
    async (c) => {
      try {
        const user = c.get('user')!;
        const orgId = c.req.header('cio-org-id')!;
        const orgRoles = (c.get('orgRoles') as Record<string, number> | undefined) ?? {};
        const { messages } = c.req.valid('json');

        return await streamStaffAssistantReply({
          orgId,
          profileId: user.id,
          roleId: orgRoles[orgId],
          messages: messages as UIMessage[]
        });
      } catch (error) {
        return handleError(c, error, 'Failed to answer');
      }
    }
  );
