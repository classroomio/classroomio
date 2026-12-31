import { ZCourseInviteTokenParam } from '@cio/utils/validation/course/invite';
import { ZInviteLinkTokenParam } from '@cio/utils/validation/invite-link';
import { acceptInviteLink, previewInviteLink } from '@api/services/invite-link';
import { acceptStudentInviteById, previewStudentInvite } from '@api/services/course/invite';
import { ZOrganizationInviteTokenParam } from '@cio/utils/validation/organization/invite';
import {
  acceptLinkInvite,
  acceptOrganizationInvite,
  acceptOrganizationInviteById,
  getPendingOrgInviteForUser,
  previewLinkInvite,
  previewOrganizationInvite
} from '@api/services/organization/invite';

import { Hono } from '@api/utils/hono';
import { apiKeyMiddleware } from '@api/middlewares/api-key';
import { authMiddleware } from '@api/middlewares/auth';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { handleError } from '@api/utils/errors';
import { invalidIdResponse } from '@api/utils/id-validation';
import { isValidUuid } from '@cio/utils/validation';
import { extractClientIp } from '@api/utils/redis/key-generators';
import { zValidator } from '@hono/zod-validator';
import * as z from 'zod';

const previewInviteRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  message: 'Too many invite preview requests. Please try again later.',
  keyGenerator: (c) => `invite_preview:${extractClientIp(c)}:${c.req.param('token')}`
});

const previewOrganizationInviteRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  message: 'Too many organization invite preview requests. Please try again later.',
  keyGenerator: (c) => `org_invite_preview:${extractClientIp(c)}:${c.req.param('token')}`
});

const acceptOrganizationInviteRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 20,
  message: 'Too many organization invite join attempts. Please try again later.',
  keyGenerator: (c) => {
    const user = c.get('user');
    const actor = user?.id ? `user:${user.id}` : `ip:${extractClientIp(c)}`;
    return `org_invite_accept:${actor}:${c.req.param('token')}`;
  }
});

const previewResourceInviteRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  message: 'Too many invite preview requests. Please try again later.',
  keyGenerator: (c) => `resource_invite_preview:${extractClientIp(c)}:${c.req.param('token')}`
});

const acceptResourceInviteRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 20,
  message: 'Too many invite join attempts. Please try again later.',
  keyGenerator: (c) => {
    const user = c.get('user');
    const actor = user?.id ? `user:${user.id}` : `ip:${extractClientIp(c)}`;
    return `resource_invite_accept:${actor}:${c.req.param('token')}`;
  }
});

const previewLinkInviteRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  message: 'Too many link invite preview requests. Please try again later.',
  keyGenerator: (c) => `link_invite_preview:${extractClientIp(c)}:${c.req.param('token')}`
});

const acceptLinkInviteRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 20,
  message: 'Too many link invite join attempts. Please try again later.',
  keyGenerator: (c) => {
    const user = c.get('user');
    const actor = user?.id ? `user:${user.id}` : `ip:${extractClientIp(c)}`;
    return `link_invite_accept:${actor}:${c.req.param('token')}`;
  }
});

const pendingInviteRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  message: 'Too many pending invite requests. Please try again later.',
  keyGenerator: (c) => {
    const user = c.get('user');
    return `invite_pending:${user?.id ?? extractClientIp(c)}`;
  }
});

const acceptByIdRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 20,
  message: 'Too many invite accept attempts. Please try again later.',
  keyGenerator: (c) => {
    const user = c.get('user');
    const actor = user?.id ? `user:${user.id}` : `ip:${extractClientIp(c)}`;
    return `org_invite_accept_by_id:${actor}:${c.req.param('inviteId')}`;
  }
});

const acceptCourseInviteByIdRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 20,
  message: 'Too many invite accept attempts. Please try again later.',
  keyGenerator: (c) => {
    const user = c.get('user');
    const actor = user?.id ? `user:${user.id}` : `ip:${extractClientIp(c)}`;
    return `course_invite_accept_by_id:${actor}:${c.req.param('inviteId')}`;
  }
});

export const inviteRouter = new Hono()
  /**
   * GET /invite/organization/pending
   * Returns the active pending org invite for the currently logged-in user.
   */
  .get('/organization/pending', authMiddleware, pendingInviteRateLimit, async (c) => {
    try {
      const user = c.get('user')!;
      const orgId = c.req.header('cio-org-id');

      if (!orgId || !user.email) {
        return c.json({ success: true, data: null }, 200);
      }

      if (!isValidUuid(orgId)) return invalidIdResponse(c, 'organization');

      const pendingInvite = await getPendingOrgInviteForUser(orgId, user.email);

      return c.json({ success: true, data: pendingInvite }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load pending invite');
    }
  })
  /**
   * POST /invite/organization/:inviteId/accept-by-id
   * Accepts an org invite by invite ID (for logged-in users with a pending invite surfaced by /pending).
   */
  .post(
    '/organization/:inviteId/accept-by-id',
    authMiddleware,
    acceptByIdRateLimit,
    zValidator('param', z.object({ inviteId: z.string().uuid() })),
    async (c) => {
      try {
        const { inviteId } = c.req.valid('param');
        const user = c.get('user')!;
        const result = await acceptOrganizationInviteById(
          inviteId,
          { id: user.id, email: user.email, emailVerified: user.emailVerified },
          { ipAddress: extractClientIp(c), userAgent: c.req.header('user-agent') || null }
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to accept organization invite');
      }
    }
  )
  /**
   * POST /invite/student/:inviteId/accept-by-id
   * Enrolls the signed-in learner through a course invite addressed to their verified email.
   */
  .post(
    '/student/:inviteId/accept-by-id',
    authMiddleware,
    acceptCourseInviteByIdRateLimit,
    zValidator('param', z.object({ inviteId: z.string().uuid() })),
    async (c) => {
      try {
        const { inviteId } = c.req.valid('param');
        const user = c.get('user')!;
        const result = await acceptStudentInviteById(
          inviteId,
          { id: user.id, email: user.email, emailVerified: user.emailVerified },
          { ipAddress: extractClientIp(c), userAgent: c.req.header('user-agent') || null }
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to accept course invite');
      }
    }
  )
  /**
   * GET /invite/student/:token
   * Server-only preview for secure invite links (API key). Returns course, org, invite for enroll page.
   */
  .get(
    '/student/:token',
    apiKeyMiddleware,
    previewInviteRateLimit,
    zValidator('param', ZCourseInviteTokenParam),
    async (c) => {
      try {
        const { token } = c.req.valid('param');

        const preview = await previewStudentInvite(token, {
          ipAddress: extractClientIp(c),
          userAgent: c.req.header('user-agent') || null
        });
        return c.json(
          {
            success: true,
            data: preview
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to load invite');
      }
    }
  )
  /**
   * GET /invite/organization/:token/preview
   * Server-only preview for organization role invites (API key)
   */
  .get(
    '/organization/:token/preview',
    apiKeyMiddleware,
    previewOrganizationInviteRateLimit,
    zValidator('param', ZOrganizationInviteTokenParam),
    async (c) => {
      try {
        const { token } = c.req.valid('param');
        const preview = await previewOrganizationInvite(token, {
          ipAddress: extractClientIp(c),
          userAgent: c.req.header('user-agent') || null
        });

        return c.json(
          {
            success: true,
            data: preview
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to load organization invite');
      }
    }
  )
  /**
   * POST /invite/organization/:token/accept
   * Authenticated organization role invite acceptance
   */
  .post(
    '/organization/:token/accept',
    authMiddleware,
    acceptOrganizationInviteRateLimit,
    zValidator('param', ZOrganizationInviteTokenParam),
    async (c) => {
      try {
        const { token } = c.req.valid('param');
        const user = c.get('user')!;
        const result = await acceptOrganizationInvite(
          token,
          {
            id: user.id,
            email: user.email
          },
          {
            ipAddress: extractClientIp(c),
            userAgent: c.req.header('user-agent') || null
          }
        );

        return c.json(
          {
            success: true,
            data: result
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to accept organization invite');
      }
    }
  )
  /**
   * GET /invite/link/:token/preview
   * Server-only preview for link invites (API key)
   */
  .get(
    '/link/:token/preview',
    apiKeyMiddleware,
    previewLinkInviteRateLimit,
    zValidator('param', ZOrganizationInviteTokenParam),
    async (c) => {
      try {
        const { token } = c.req.valid('param');
        const preview = await previewLinkInvite(token, {
          ipAddress: extractClientIp(c),
          userAgent: c.req.header('user-agent') || null
        });
        return c.json({ success: true, data: preview }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load link invite');
      }
    }
  )
  /**
   * POST /invite/link/:token/accept
   * Authenticated link invite acceptance — adds the user to the org
   */
  .post(
    '/link/:token/accept',
    authMiddleware,
    acceptLinkInviteRateLimit,
    zValidator('param', ZOrganizationInviteTokenParam),
    async (c) => {
      try {
        const { token } = c.req.valid('param');
        const user = c.get('user')!;
        const result = await acceptLinkInvite(
          token,
          { id: user.id, email: user.email, emailVerified: user.emailVerified },
          { ipAddress: extractClientIp(c), userAgent: c.req.header('user-agent') || null }
        );
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to accept link invite');
      }
    }
  )
  /**
   * GET /invite/r/:token/preview
   * Server-only preview for resource share links (course, cohort, ...).
   */
  .get(
    '/r/:token/preview',
    apiKeyMiddleware,
    previewResourceInviteRateLimit,
    zValidator('param', ZInviteLinkTokenParam),
    async (c) => {
      try {
        const { token } = c.req.valid('param');
        const preview = await previewInviteLink(token);

        return c.json({ success: true, data: preview }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load invite');
      }
    }
  )
  /**
   * POST /invite/r/:token/accept
   * Authenticated resource share-link acceptance.
   */
  .post(
    '/r/:token/accept',
    authMiddleware,
    acceptResourceInviteRateLimit,
    zValidator('param', ZInviteLinkTokenParam),
    async (c) => {
      try {
        const { token } = c.req.valid('param');
        const user = c.get('user')!;
        const result = await acceptInviteLink(
          token,
          { id: user.id, email: user.email },
          { ipAddress: extractClientIp(c), userAgent: c.req.header('user-agent') || null }
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to accept invite');
      }
    }
  );
