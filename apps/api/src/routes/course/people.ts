import {
  ZAddCourseMembers,
  ZCourseMembersMemberParam,
  ZCourseMembersListQuery,
  ZCourseMembersParam,
  ZResetCourseMemberProgressParam,
  ZUpdateCourseMember
} from '@cio/utils/validation/course/people';
import {
  addMembers,
  deleteMember,
  listPaginatedCourseMembers,
  resetMemberCourseProgress,
  updateMember
} from '@api/services/course/people';

import { Hono } from '@api/utils/hono';
import { ZCourseUserAnalyticsParam, ZCourseUserAnalyticsQuery } from '@cio/utils/validation/course';
import { courseTeamMemberMiddleware } from '@api/middlewares/course-team-member';
import { getUserCourseAnalytics } from '@cio/core/services/course/course';
import { handleError } from '@api/utils/errors';
import { invalidIdParamHook } from '@api/utils/id-validation';
import { zValidator } from '@hono/zod-validator';

export const membersRouter = new Hono()
  /**
   * GET /course/:courseId/members
   * Gets one page of course members for a course, filtered by search term, role and enrollment source
   * Requires authentication and course team membership (admin/tutor role)
   */
  .get(
    '/',
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseMembersParam, invalidIdParamHook),
    zValidator('query', ZCourseMembersListQuery),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        // `source` rides through the service to the query layer untouched.
        const query = c.req.valid('query');
        const result = await listPaginatedCourseMembers(courseId, query);
        const pagination = {
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages
        };

        return c.json(
          {
            success: true,
            data: result.items,
            pagination
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch course members');
      }
    }
  )
  /**
   * POST /course/:courseId/members
   * Adds one or more course members to a course
   * Accepts either a single member (ZAddCourseMember) or multiple members (ZAddCourseMembers)
   * Requires authentication and course team membership (admin/tutor role)
   */
  .post(
    '/',
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseMembersParam, invalidIdParamHook),
    zValidator('json', ZAddCourseMembers),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const members = c.req.valid('json');

        const addedMembers = await addMembers(courseId, members, 'dashboard', {
          actorProfileId: c.get('user')?.id ?? null
        });

        return c.json(
          {
            success: true,
            data: addedMembers
          },
          201
        );
      } catch (error) {
        return handleError(c, error, 'Failed to add course member(s)');
      }
    }
  )
  /**
   * PUT /course/:courseId/members/:memberId
   * Updates a course member
   * Requires authentication and course team membership (admin/tutor role)
   */
  .put(
    '/:memberId',
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseMembersMemberParam, invalidIdParamHook),
    zValidator('json', ZUpdateCourseMember),
    async (c) => {
      try {
        const { courseId, memberId } = c.req.valid('param');
        const validatedData = c.req.valid('json');

        const user = c.get('user');
        const member = await updateMember(courseId, memberId, validatedData, user?.id);

        return c.json(
          {
            success: true,
            data: member
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to update course member');
      }
    }
  )
  /**
   * DELETE /course/:courseId/members/:memberId
   * Deletes a course member
   * Requires authentication and course team membership (admin/tutor role)
   */
  .delete(
    '/:memberId',
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseMembersMemberParam, invalidIdParamHook),
    async (c) => {
      try {
        const { courseId, memberId } = c.req.valid('param');
        const member = await deleteMember(courseId, memberId, { actorProfileId: c.get('user')?.id ?? null });

        return c.json(
          {
            success: true,
            data: member
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to delete course member');
      }
    }
  )
  /**
   * POST /course/:courseId/members/:memberId/reset-progress
   * Clears all learner progress for a course member while keeping them enrolled.
   * Requires authentication and course team membership (admin/tutor role)
   */
  .post(
    '/:memberId/reset-progress',
    courseTeamMemberMiddleware,
    zValidator('param', ZResetCourseMemberProgressParam, invalidIdParamHook),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { courseId, memberId } = c.req.valid('param');
        const summary = await resetMemberCourseProgress(courseId, memberId, user.id);

        return c.json(
          {
            success: true,
            data: summary
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to reset course member progress');
      }
    }
  )
  /**
   * GET /course/:courseId/members/:userId/analytics
   * Gets user course analytics for a specific course
   * Requires authentication and course membership
   */
  .get(
    '/:userId/analytics',
    courseTeamMemberMiddleware,
    zValidator('param', ZCourseUserAnalyticsParam, invalidIdParamHook),
    zValidator('query', ZCourseUserAnalyticsQuery),
    async (c) => {
      try {
        const { courseId, userId } = c.req.valid('param');
        const { includeProgressImpact } = c.req.valid('query');
        const analytics = await getUserCourseAnalytics(courseId, userId, { includeProgressImpact });

        return c.json(
          {
            success: true,
            data: analytics
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch user course analytics');
      }
    }
  );
