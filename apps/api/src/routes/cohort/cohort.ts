import * as z from 'zod';

import {
  ZAddCourseToCohort,
  ZAddCohortMembers,
  ZAssignExistingStudentsToCohort,
  ZCohortNewsfeedListQuery,
  ZCreateCohort,
  ZCreateCohortGoal,
  ZCreateCohortNewsfeed,
  ZCreateCohortNewsfeedComment,
  ZInviteStudentsToCohort,
  ZRemindOverdueCohortGoals,
  ZUpdateCohort,
  ZUpdateCohortGoal,
  ZUpdateCohortMember,
  ZUpdateCohortNewsfeed,
  ZUpdateCohortReaction,
  ZCohortPeopleParam,
  ZCohortPeopleQuery,
  ZShiftCohortSchedule,
  ZUpdateCohortSchedule
} from '@cio/utils/validation/cohort';
import {
  addCourseToCohortService,
  addCohortMembers,
  createCohort,
  createCohortNewsfeedCommentService,
  createCohortNewsfeedService,
  deleteCohort,
  removeCohortMemberService,
  deleteCohortNewsfeedCommentService,
  deleteCohortNewsfeedService,
  getEnrolledCohorts,
  getCohort,
  listAddableCohortCoursesService,
  listOrgCohorts,
  listCohortCourses,
  listCohortMembers,
  listPaginatedCohortPeople,
  listCohortNewsfeed,
  listCohortNewsfeedComments,
  removeCourseFromCohortService,
  updateCohort,
  updateCohortMemberService,
  updateCohortNewsfeedReactionService,
  updateCohortNewsfeedService
} from '@api/services/cohort/cohort';
import { assignExistingStudentsToCohort, inviteStudentsToCohort } from '@api/services/cohort/invite';
import {
  getCohortCourseSchedule,
  shiftCohortCourseSchedule,
  updateCohortCourseSchedule
} from '@api/services/cohort/schedule';
import {
  fetchInviteLinkForResource,
  getOrCreateInviteLinkForResource,
  toggleInviteLinkForResource
} from '@api/services/invite-link';
import { ZToggleInviteLink } from '@cio/utils/validation/invite-link';
import { ZAddableCoursesQuery } from '@cio/utils/validation/course';
import {
  archiveGoal,
  createGoal,
  evaluateGoal,
  evaluateCohortGoals,
  getGoal,
  getMyGoals,
  getOrgGoalsOverview,
  listGoals,
  removeGoal,
  sendOverdueCohortGoalRemindersNow,
  updateGoal
} from '@api/services/cohort/goal';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { orgTeamMemberMiddleware } from '@api/middlewares/org-team-member';
import { cohortMemberMiddleware } from '@api/middlewares/cohort-member';
import { cohortTeamMemberMiddleware } from '@api/middlewares/cohort-team-member';
import { cohortNewsfeedCommentAuthorOrTeamMiddleware } from '@api/middlewares/cohort-newsfeed-comment-author-or-team';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { AppError, ErrorCodes, handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';

const ZCohortParam = z.object({ cohortId: z.string().uuid() });
const ZMemberParam = z.object({ cohortId: z.string().uuid(), memberId: z.string().uuid() });
const ZCourseParam = z.object({ cohortId: z.string().uuid(), courseId: z.string().uuid() });
const ZFeedParam = z.object({ cohortId: z.string().uuid(), feedId: z.string().uuid() });
const ZCommentParam = z.object({
  cohortId: z.string().uuid(),
  feedId: z.string().uuid(),
  commentId: z.coerce.number().int()
});
const ZGoalParam = z.object({ cohortId: z.string().uuid(), goalId: z.string().uuid() });
const ZOrgQuery = z.object({ organizationId: z.string().uuid() });

const cohortGoalReminderRateLimit = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  message: 'Too many reminders. Please try again shortly.',
  keyGenerator: (c) => `cohort_goal_remind:${c.get('user')?.id ?? 'anonymous'}`
});

export const cohortRouter = new Hono()
  // ── Enrolled Cohorts (LMS) ─── must be before /:cohortId ───────────────

  /**
   * GET /cohort/enrolled
   * Get cohorts the current user is enrolled in
   */
  .get('/enrolled', authMiddleware, async (c) => {
    try {
      const user = c.get('user')!;
      const cohorts = await getEnrolledCohorts(user.id);
      return c.json({ success: true, data: cohorts }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to get enrolled cohorts');
    }
  })

  // ── Cohorts ───────────────────────────────────────────────────────────────

  /**
   * GET /cohort?organizationId=...
   * List all cohorts for an org
   */
  .get('/', authMiddleware, zValidator('query', ZOrgQuery), async (c) => {
    try {
      const user = c.get('user')!;
      const { organizationId } = c.req.valid('query');
      const cohorts = await listOrgCohorts(organizationId, user.id);
      return c.json({ success: true, data: cohorts }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list cohorts');
    }
  })

  /**
   * POST /cohort
   * Create a new cohort
   */
  .post(
    '/',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('json', ZCreateCohort.extend({ organizationId: z.string().uuid() })),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { organizationId, ...data } = c.req.valid('json');
        if (organizationId !== c.req.header('cio-org-id')) {
          throw new AppError('Organization mismatch', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403);
        }
        const cohort = await createCohort(organizationId, user.id, data);
        return c.json({ success: true, data: cohort }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create cohort');
      }
    }
  )

  /**
   * GET /cohort/:cohortId
   * Get a cohort by ID
   */
  .get('/:cohortId', authMiddleware, cohortMemberMiddleware, zValidator('param', ZCohortParam), async (c) => {
    try {
      const { cohortId } = c.req.valid('param');
      const cohort = await getCohort(cohortId);
      return c.json({ success: true, data: cohort }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to get cohort');
    }
  })

  /**
   * PUT /cohort/:cohortId
   * Update a cohort
   */
  .put(
    '/:cohortId',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    zValidator('json', ZUpdateCohort),
    async (c) => {
      try {
        const { cohortId } = c.req.valid('param');
        const data = c.req.valid('json');
        const cohort = await updateCohort(cohortId, data);
        return c.json({ success: true, data: cohort }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update cohort');
      }
    }
  )

  /**
   * DELETE /cohort/:cohortId
   * Delete a cohort
   */
  .delete('/:cohortId', authMiddleware, cohortTeamMemberMiddleware, zValidator('param', ZCohortParam), async (c) => {
    try {
      const { cohortId } = c.req.valid('param');
      const cohort = await deleteCohort(cohortId);
      return c.json({ success: true, data: cohort }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to delete cohort');
    }
  })

  // ── Members ───────────────────────────────────────────────────────────────

  /**
   * GET /cohort/:cohortId/members
   * List cohort members
   */
  .get('/:cohortId/members', authMiddleware, cohortMemberMiddleware, zValidator('param', ZCohortParam), async (c) => {
    try {
      const { cohortId } = c.req.valid('param');
      const members = await listCohortMembers(cohortId);
      return c.json({ success: true, data: members }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list cohort members');
    }
  })

  /**
   * Returns one filtered, sorted page of the cohort roster.
   */
  .get(
    '/:cohortId/people',
    authMiddleware,
    cohortMemberMiddleware,
    zValidator('param', ZCohortPeopleParam),
    zValidator('query', ZCohortPeopleQuery),
    async (c) => {
      try {
        const { cohortId } = c.req.valid('param');
        const result = await listPaginatedCohortPeople(cohortId, c.req.valid('query'));

        return c.json({ success: true, data: result.items, pagination: result.pagination }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to list cohort people');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/members
   * Add members to a cohort
   */
  .post(
    '/:cohortId/members',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    zValidator('json', ZAddCohortMembers),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { cohortId } = c.req.valid('param');
        const data = c.req.valid('json');
        const result = await addCohortMembers(cohortId, data, user.id);
        return c.json({ success: true, data: result }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to add cohort members');
      }
    }
  )

  /**
   * PUT /cohort/:cohortId/members/:memberId
   * Update a cohort member's role
   */
  .put(
    '/:cohortId/members/:memberId',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZMemberParam),
    zValidator('json', ZUpdateCohortMember),
    async (c) => {
      try {
        const { cohortId, memberId } = c.req.valid('param');
        const data = c.req.valid('json');
        const member = await updateCohortMemberService(cohortId, memberId, data);
        return c.json({ success: true, data: member }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update cohort member');
      }
    }
  )

  /**
   * DELETE /cohort/:cohortId/members/:memberId
   * Remove a member from a cohort
   */
  .delete(
    '/:cohortId/members/:memberId',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZMemberParam),
    async (c) => {
      try {
        const { cohortId, memberId } = c.req.valid('param');
        const member = await removeCohortMemberService(cohortId, memberId, c.get('user')?.id ?? null);
        return c.json({ success: true, data: member }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to remove cohort member');
      }
    }
  )

  // ── Invite ────────────────────────────────────────────────────────────────

  /**
   * POST /cohort/:cohortId/invite
   * Invite new students to a cohort by CSV emails. Issues org invites
   * pre-tagged with this cohort so accept auto-enrolls them.
   * Gated by cohort-team-member middleware — Cohort ADMINs/TUTORs can
   * invite into their own cohort without org-admin rights.
   */
  .post(
    '/:cohortId/invite',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    zValidator('json', ZInviteStudentsToCohort),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { cohortId } = c.req.valid('param');
        const data = c.req.valid('json');
        const result = await inviteStudentsToCohort(cohortId, data, user.id);
        return c.json({ success: true, data: result }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to invite students to cohort');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/invite/assign
   * Assign existing org-audience student profiles to a cohort.
   */
  .post(
    '/:cohortId/invite/assign',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    zValidator('json', ZAssignExistingStudentsToCohort),
    async (c) => {
      try {
        const { cohortId } = c.req.valid('param');
        const data = c.req.valid('json');
        const result = await assignExistingStudentsToCohort(cohortId, data, 'dashboard', c.get('user')?.id ?? null);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to assign students to cohort');
      }
    }
  )

  // ── Invite link ───────────────────────────────────────────────────────────

  /**
   * GET /cohort/:cohortId/invite-link
   * Returns the cohort's shareable join link, or null if one was never created.
   */
  .get(
    '/:cohortId/invite-link',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    async (c) => {
      try {
        const { cohortId } = c.req.valid('param');
        const result = await fetchInviteLinkForResource('COHORT', cohortId);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load cohort invite link');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/invite-link
   * Returns the cohort's shareable join link, creating it on first call.
   */
  .post(
    '/:cohortId/invite-link',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { cohortId } = c.req.valid('param');
        const result = await getOrCreateInviteLinkForResource('COHORT', cohortId, user.id);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to create cohort invite link');
      }
    }
  )

  /**
   * PATCH /cohort/:cohortId/invite-link
   * Disables or re-enables the cohort's shareable join link.
   */
  .patch(
    '/:cohortId/invite-link',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    zValidator('json', ZToggleInviteLink),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { cohortId } = c.req.valid('param');
        const { isRevoked } = c.req.valid('json');
        const result = await toggleInviteLinkForResource('COHORT', cohortId, isRevoked, user.id);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update cohort invite link');
      }
    }
  )

  // ── Courses ───────────────────────────────────────────────────────────────

  /**
   * GET /cohort/:cohortId/courses
   * List courses in a cohort
   */
  .get('/:cohortId/courses', authMiddleware, cohortMemberMiddleware, zValidator('param', ZCohortParam), async (c) => {
    try {
      const user = c.get('user')!;
      const { cohortId } = c.req.valid('param');
      const courses = await listCohortCourses(cohortId, user.id);
      return c.json({ success: true, data: courses }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list cohort courses');
    }
  })

  /**
   * GET /cohort/:cohortId/available-courses
   * Pages the courses the cohort can still add (add-courses picker)
   */
  .get(
    '/:cohortId/available-courses',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    zValidator('query', ZAddableCoursesQuery),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { cohortId } = c.req.valid('param');
        const query = c.req.valid('query');
        const result = await listAddableCohortCoursesService(cohortId, user.id, query);

        return c.json({ success: true, data: result.items, pagination: result.pagination }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to list available courses');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/courses
   * Add a course to a cohort
   */
  .post(
    '/:cohortId/courses',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    zValidator('json', ZAddCourseToCohort),
    async (c) => {
      try {
        const { cohortId } = c.req.valid('param');
        const data = c.req.valid('json');
        const result = await addCourseToCohortService(cohortId, data);
        return c.json({ success: true, data: result }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to add course to cohort');
      }
    }
  )

  /**
   * DELETE /cohort/:cohortId/courses/:courseId
   * Remove a course from a cohort
   */
  .delete(
    '/:cohortId/courses/:courseId',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCourseParam),
    async (c) => {
      try {
        const { cohortId, courseId } = c.req.valid('param');
        const result = await removeCourseFromCohortService(cohortId, courseId);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to remove course from cohort');
      }
    }
  )

  /**
   * GET /cohort/:cohortId/courses/:courseId/schedule
   * The cohort's schedule for every lesson and exercise of a course
   */
  .get(
    '/:cohortId/courses/:courseId/schedule',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCourseParam),
    async (c) => {
      try {
        const { cohortId, courseId } = c.req.valid('param');
        const schedule = await getCohortCourseSchedule(cohortId, courseId);
        return c.json({ success: true, data: schedule }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to load cohort schedule');
      }
    }
  )

  /**
   * PUT /cohort/:cohortId/courses/:courseId/schedule
   * Save the cohort's schedule for some lessons and exercises
   */
  .put(
    '/:cohortId/courses/:courseId/schedule',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCourseParam),
    zValidator('json', ZUpdateCohortSchedule),
    async (c) => {
      try {
        const { cohortId, courseId } = c.req.valid('param');
        const { items } = c.req.valid('json');
        const schedule = await updateCohortCourseSchedule(cohortId, courseId, items);
        return c.json({ success: true, data: schedule }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to save cohort schedule');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/courses/:courseId/schedule/shift
   * Replace the cohort's schedule with another cohort's, moved by N days
   */
  .post(
    '/:cohortId/courses/:courseId/schedule/shift',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCourseParam),
    zValidator('json', ZShiftCohortSchedule),
    async (c) => {
      try {
        const { cohortId, courseId } = c.req.valid('param');
        const data = c.req.valid('json');
        await shiftCohortCourseSchedule(cohortId, courseId, data);
        const schedule = await getCohortCourseSchedule(cohortId, courseId);
        return c.json({ success: true, data: schedule }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to copy cohort schedule');
      }
    }
  )

  // ── Newsfeed ──────────────────────────────────────────────────────────────

  /**
   * GET /cohort/:cohortId/newsfeed
   * List newsfeed for a cohort (paginated)
   */
  .get(
    '/:cohortId/newsfeed',
    authMiddleware,
    cohortMemberMiddleware,
    zValidator('param', ZCohortParam),
    zValidator('query', ZCohortNewsfeedListQuery),
    async (c) => {
      try {
        const { cohortId } = c.req.valid('param');
        const { cursor, limit } = c.req.valid('query');
        const result = await listCohortNewsfeed(cohortId, { cursor, limit });
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to list cohort newsfeed');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/newsfeed
   * Create a newsfeed post
   */
  .post(
    '/:cohortId/newsfeed',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    zValidator('json', ZCreateCohortNewsfeed),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { cohortId } = c.req.valid('param');
        const data = c.req.valid('json');
        const feed = await createCohortNewsfeedService(cohortId, user.id, data);
        return c.json({ success: true, data: feed }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create cohort newsfeed post');
      }
    }
  )

  /**
   * PUT /cohort/:cohortId/newsfeed/:feedId
   * Update a newsfeed post
   */
  .put(
    '/:cohortId/newsfeed/:feedId',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZFeedParam),
    zValidator('json', ZUpdateCohortNewsfeed),
    async (c) => {
      try {
        const { cohortId, feedId } = c.req.valid('param');
        const data = c.req.valid('json');
        const feed = await updateCohortNewsfeedService(cohortId, feedId, data);
        return c.json({ success: true, data: feed }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update cohort newsfeed post');
      }
    }
  )

  /**
   * PUT /cohort/:cohortId/newsfeed/:feedId/react
   * Update reaction on a newsfeed post
   */
  .put(
    '/:cohortId/newsfeed/:feedId/react',
    authMiddleware,
    cohortMemberMiddleware,
    zValidator('param', ZFeedParam),
    zValidator('json', ZUpdateCohortReaction),
    async (c) => {
      try {
        const { cohortId, feedId } = c.req.valid('param');
        const data = c.req.valid('json');
        const feed = await updateCohortNewsfeedReactionService(cohortId, feedId, data);
        return c.json({ success: true, data: feed }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update cohort newsfeed reaction');
      }
    }
  )

  /**
   * DELETE /cohort/:cohortId/newsfeed/:feedId
   * Delete a newsfeed post
   */
  .delete(
    '/:cohortId/newsfeed/:feedId',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZFeedParam),
    async (c) => {
      try {
        const { cohortId, feedId } = c.req.valid('param');
        const feed = await deleteCohortNewsfeedService(cohortId, feedId);
        return c.json({ success: true, data: feed }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to delete cohort newsfeed post');
      }
    }
  )

  /**
   * GET /cohort/:cohortId/newsfeed/:feedId/comments
   * List comments on a newsfeed post
   */
  .get(
    '/:cohortId/newsfeed/:feedId/comments',
    authMiddleware,
    cohortMemberMiddleware,
    zValidator('param', ZFeedParam),
    async (c) => {
      try {
        const { cohortId, feedId } = c.req.valid('param');
        const comments = await listCohortNewsfeedComments(cohortId, feedId);
        return c.json({ success: true, data: comments }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to list cohort newsfeed comments');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/newsfeed/:feedId/comment
   * Create a comment on a newsfeed post
   */
  .post(
    '/:cohortId/newsfeed/:feedId/comment',
    authMiddleware,
    cohortMemberMiddleware,
    zValidator('param', ZFeedParam),
    zValidator('json', ZCreateCohortNewsfeedComment),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { cohortId, feedId } = c.req.valid('param');
        const data = c.req.valid('json');
        const comment = await createCohortNewsfeedCommentService(cohortId, feedId, user.id, data);
        return c.json({ success: true, data: comment }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create cohort newsfeed comment');
      }
    }
  )

  /**
   * DELETE /cohort/:cohortId/newsfeed/:feedId/comment/:commentId
   * Delete a comment on a newsfeed post
   */
  .delete(
    '/:cohortId/newsfeed/:feedId/comment/:commentId',
    authMiddleware,
    cohortNewsfeedCommentAuthorOrTeamMiddleware,
    zValidator('param', ZCommentParam),
    async (c) => {
      try {
        const { cohortId, feedId, commentId } = c.req.valid('param');
        const comment = await deleteCohortNewsfeedCommentService(cohortId, feedId, commentId);
        return c.json({ success: true, data: comment }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to delete cohort newsfeed comment');
      }
    }
  )

  // ── Goals ─────────────────────────────────────────────────────────────────

  /**
   * GET /cohort/my/goals
   * Goal assignments for the current authenticated user across all their cohorts.
   * Used by the LMS "Your Goals" widget.
   */
  .get('/my/goals', authMiddleware, async (c) => {
    try {
      const user = c.get('user')!;
      const goals = await getMyGoals(user.id);
      return c.json({ success: true, data: goals }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load goals');
    }
  })

  /**
   * GET /cohort/goals/overview?organizationId=...
   * Cross-cohort goal roll-up for the org owner. One entry per active goal
   * with per-status learner counts, scoped to the org via header + query.
   */
  .get('/goals/overview', authMiddleware, orgTeamMemberMiddleware, zValidator('query', ZOrgQuery), async (c) => {
    try {
      const { organizationId } = c.req.valid('query');
      const overview = await getOrgGoalsOverview(organizationId);
      return c.json({ success: true, data: overview }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load goals overview');
    }
  })

  /**
   * GET /cohort/:cohortId/goals
   */
  .get('/:cohortId/goals', authMiddleware, cohortMemberMiddleware, zValidator('param', ZCohortParam), async (c) => {
    try {
      const { cohortId } = c.req.valid('param');
      const goals = await listGoals(cohortId);
      return c.json({ success: true, data: goals }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list cohort goals');
    }
  })

  /**
   * POST /cohort/:cohortId/goals
   */
  .post(
    '/:cohortId/goals',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    zValidator('json', ZCreateCohortGoal),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { cohortId } = c.req.valid('param');
        const data = c.req.valid('json');
        const goal = await createGoal(cohortId, user.id, data);
        return c.json({ success: true, data: goal }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create cohort goal');
      }
    }
  )

  /**
   * GET /cohort/:cohortId/goals/:goalId
   */
  .get(
    '/:cohortId/goals/:goalId',
    authMiddleware,
    cohortMemberMiddleware,
    zValidator('param', ZGoalParam),
    async (c) => {
      try {
        const { cohortId, goalId } = c.req.valid('param');
        const goal = await getGoal(cohortId, goalId);
        return c.json({ success: true, data: goal }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to get cohort goal');
      }
    }
  )

  /**
   * PUT /cohort/:cohortId/goals/:goalId
   */
  .put(
    '/:cohortId/goals/:goalId',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZGoalParam),
    zValidator('json', ZUpdateCohortGoal),
    async (c) => {
      try {
        const { cohortId, goalId } = c.req.valid('param');
        const data = c.req.valid('json');
        const goal = await updateGoal(cohortId, goalId, data);
        return c.json({ success: true, data: goal }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update cohort goal');
      }
    }
  )

  /**
   * DELETE /cohort/:cohortId/goals/:goalId
   * Hard delete (vs. archive). Use PUT with status=archived to preserve history.
   */
  .delete(
    '/:cohortId/goals/:goalId',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZGoalParam),
    async (c) => {
      try {
        const { cohortId, goalId } = c.req.valid('param');
        const goal = await removeGoal(cohortId, goalId);
        return c.json({ success: true, data: goal }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to delete cohort goal');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/goals/:goalId/archive
   */
  .post(
    '/:cohortId/goals/:goalId/archive',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZGoalParam),
    async (c) => {
      try {
        const { cohortId, goalId } = c.req.valid('param');
        const goal = await archiveGoal(cohortId, goalId);
        return c.json({ success: true, data: goal }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to archive cohort goal');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/goals/:goalId/evaluate
   * Force a re-evaluation of one goal's per-learner statuses.
   */
  .post(
    '/:cohortId/goals/:goalId/evaluate',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZGoalParam),
    async (c) => {
      try {
        const { cohortId, goalId } = c.req.valid('param');
        const goal = await getGoal(cohortId, goalId);
        const result = await evaluateGoal(goal.id);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to evaluate cohort goal');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/goals/evaluate-all
   * Force a re-evaluation of every active goal in the cohort.
   */
  .post(
    '/:cohortId/goals/evaluate-all',
    authMiddleware,
    cohortTeamMemberMiddleware,
    zValidator('param', ZCohortParam),
    async (c) => {
      try {
        const { cohortId } = c.req.valid('param');
        const result = await evaluateCohortGoals(cohortId);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to evaluate cohort goals');
      }
    }
  )

  /**
   * POST /cohort/:cohortId/goal-assignments/remind-overdue
   * Email every overdue student on the cohort's active goals.
   */
  .post(
    '/:cohortId/goal-assignments/remind-overdue',
    authMiddleware,
    cohortTeamMemberMiddleware,
    cohortGoalReminderRateLimit,
    zValidator('param', ZCohortParam),
    zValidator('json', ZRemindOverdueCohortGoals),
    async (c) => {
      try {
        const { cohortId } = c.req.valid('param');
        const input = c.req.valid('json');
        const result = await sendOverdueCohortGoalRemindersNow(cohortId, input);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to send reminders');
      }
    }
  );
