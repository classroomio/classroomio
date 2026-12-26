import {
  ZCourseInviteAuditParam,
  ZCourseInviteParam,
  ZCourseInviteRevokeParam,
  ZCreateCourseInvite,
  ZResendCourseInvite
} from '@cio/utils/validation/course/invite';
import { ZToggleInviteLink } from '@cio/utils/validation/invite-link';
import {
  createStudentInvite,
  getStudentInviteAuditTrail,
  listStudentInvites,
  resendCourseInvitation,
  revokeStudentInvite
} from '@api/services/course/invite';
import {
  fetchInviteLinkForResource,
  getOrCreateInviteLinkForResource,
  toggleInviteLinkForResource
} from '@api/services/invite-link';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { createCourseInviteRateLimit } from '@api/middlewares/course-invite-rate-limit';
import { extractClientIp } from '@api/utils/redis/key-generators';
import { handleError } from '@api/utils/errors';
import { invalidIdParamHook } from '@api/utils/id-validation';
import { zValidator } from '@hono/zod-validator';

const createInviteRateLimit = createCourseInviteRateLimit((c) => {
  const userId = c.get('user')?.id;

  return userId ? { userId } : { ip: extractClientIp(c) };
});

export const invitesRouter = new Hono()
  /**
   * GET /course/:courseId/invites
   * Lists secure invites for a course (team/admin only)
   */
  .get(
    '/',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseInviteParam, invalidIdParamHook),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const invites = await listStudentInvites(courseId);

        return c.json(
          {
            success: true,
            data: invites
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to list invites');
      }
    }
  )
  /**
   * POST /course/:courseId/invites
   * Creates a secure student invite token for a course (team/admin only)
   */
  .post(
    '/',
    authMiddleware,
    courseTeamMemberMiddleware,
    createInviteRateLimit,
    zValidator('param', ZCourseInviteParam, invalidIdParamHook),
    zValidator('json', ZCreateCourseInvite),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { courseId } = c.req.valid('param');
        const payload = c.req.valid('json');

        const invite = await createStudentInvite(courseId, user.id, payload);

        return c.json(
          {
            success: true,
            data: invite
          },
          201
        );
      } catch (error) {
        return handleError(c, error, 'Failed to create invite');
      }
    }
  )
  /**
   * GET /course/:courseId/invites/link
   * Returns the course's shareable join link, or null if one was never created.
   */
  .get(
    '/link',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseInviteParam, invalidIdParamHook),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const invite = await fetchInviteLinkForResource('COURSE', courseId);

        return c.json({ success: true, data: invite }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load course invite link');
      }
    }
  )
  /**
   * POST /course/:courseId/invites/link
   * Returns the course's shareable join link, creating it on first call.
   */
  .post(
    '/link',
    authMiddleware,
    courseTeamMemberMiddleware,
    createInviteRateLimit,
    zValidator('param', ZCourseInviteParam, invalidIdParamHook),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { courseId } = c.req.valid('param');
        const invite = await getOrCreateInviteLinkForResource('COURSE', courseId, user.id);

        return c.json({ success: true, data: invite }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to create course invite link');
      }
    }
  )
  /**
   * PATCH /course/:courseId/invites/link
   * Disables or re-enables the course's shareable join link.
   */
  .patch(
    '/link',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseInviteParam, invalidIdParamHook),
    zValidator('json', ZToggleInviteLink),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { courseId } = c.req.valid('param');
        const { isRevoked } = c.req.valid('json');
        const invite = await toggleInviteLinkForResource('COURSE', courseId, isRevoked, user.id);

        return c.json({ success: true, data: invite }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update course invite link');
      }
    }
  )
  /**
   * POST /course/:courseId/invites/resend
   * Sends one email a fresh link to their organization invite with this course on it.
   */
  .post(
    '/resend',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseInviteParam, invalidIdParamHook),
    zValidator('json', ZResendCourseInvite),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const { email, sendEmail } = c.req.valid('json');
        const user = c.get('user')!;
        const resent = await resendCourseInvitation(courseId, user.id, email, sendEmail);

        return c.json(
          {
            success: true,
            data: resent
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to resend invite');
      }
    }
  )
  /**
   * POST /course/:courseId/invites/:inviteId/revoke
   * Revokes a course invite, or removes this course from an organization invite (team/admin only)
   */
  .post(
    '/:inviteId/revoke',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseInviteRevokeParam, invalidIdParamHook),
    async (c) => {
      try {
        const { courseId, inviteId } = c.req.valid('param');
        const user = c.get('user')!;
        const revoked = await revokeStudentInvite(courseId, inviteId, user.id);

        return c.json(
          {
            success: true,
            data: revoked
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to revoke invite');
      }
    }
  )
  /**
   * GET /course/:courseId/invites/:inviteId/audit
   * Lists audit trail for an invite (team/admin only)
   */
  .get(
    '/:inviteId/audit',
    authMiddleware,
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseInviteAuditParam, invalidIdParamHook),
    async (c) => {
      try {
        const { courseId, inviteId } = c.req.valid('param');
        const audit = await getStudentInviteAuditTrail(courseId, inviteId);

        return c.json(
          {
            success: true,
            data: audit
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to load invite audit');
      }
    }
  );
