import {
  ZAssignAudienceCourses,
  ZAudienceInviteByEmail,
  ZCancelOrgPlan,
  ZClaimEarlyAdopterPlan,
  ZCourseReorder,
  ZCreateLinkInvite,
  ZCreateOrgPlan,
  ZCreateOrganization,
  ZEarlyAdopterSubscriptionEvent,
  ZAudienceExportQuery,
  ZBulkAudienceAction,
  ZEnrolledCoursesQuery,
  ZGetAudienceQuery,
  ZGetCoursesBySiteName,
  ZActivateLandingTemplate,
  ZGetPublicLandingPageQuery,
  ZPreviewLandingTemplateQuery,
  ZGetEarnedCertificates,
  ZGetEnrolled,
  ZGetLinkInvite,
  ZGetOrgSetup,
  ZGetOrganizationCoursesQuery,
  ZGetOrganizations,
  ZGetLearningPathsBySiteName,
  ZGetRecommendedLearningPaths,
  ZGetUserAnalytics,
  ZImportAudienceMembers,
  ZMarkOrgPlanPastDue,
  ZInviteTeamMembers,
  ZLMSExercisesParam,
  ZRemoveTeamMember,
  ZUpdateTeamMemberRole,
  ZToggleLinkInvite,
  ZUndoBulkAudienceAction,
  ZUpdateOrgPlan,
  ZUpdateOrganization,
  ZGetLandingHeroVideoBySiteName,
  getLandingHeroVideo
} from '@cio/utils/validation/organization';
import type { THeroVideo } from '@cio/utils/validation/media';
import { assertHeroVideoInOrg } from '@api/services/assets/hero-video';
import { assertMcpAutomationUsageAllowed, recordMcpAutomationUsage } from '@api/services/organization/automation-usage';
import {
  assignAudienceToCourses,
  importAudienceMembers,
  resendAudienceInvite,
  revokeAudiencePendingInvite
} from '@api/services/organization/audience';
import { getAudienceExportRows } from '@api/services/organization/audience-export';
import {
  applyBulkAudienceAction,
  getBulkAudienceActionStatus,
  previewBulkAudienceAction,
  undoBulkAudienceAction
} from '@api/services/organization/audience-bulk';
import {
  activateOrgPlan,
  cancelOrgPlan,
  createOrg,
  createOrgPlan,
  getFirstOrgForSelfHosted,
  getOrgAudience,
  getOrgSetupData,
  getOrgTeam,
  getOrganizationCourses,
  getOrganizationNavCounts,
  getOrganizationsWithFilters,
  getPublicCourses,
  getPublicOrgLandingPageDescriptor,
  activateLandingTemplate,
  previewOrganizationLandingTemplate,
  getPublicLearningPaths,
  getPublicLandingHeroVideo,
  getRecommendedCourses,
  getUserAnalytics,
  getUserEarnedCertificates,
  getUserEnrolledCourses,
  getUserEnrolled,
  getRecommendedLearningPaths,
  removeAudienceMember,
  removeTeamMember,
  reorderOrgCourses,
  updateTeamMemberRole,
  updateOrg,
  updateOrgPlan
} from '@api/services/organization';

import { Hono } from '@api/utils/hono';
import { ROLE } from '@cio/utils/constants';
import { TOrganization } from '@db/types';
import { assetsRouter } from '@api/routes/organization/assets';
import { joinOrganization } from '@api/services/organization/join';
import { markOrgPlanPastDue } from '@api/services/organization/payment-status';
import { organizationAiTutorRouter } from '@api/routes/organization/ai-tutor';
import { organizationTranscriptionRouter } from '@api/routes/organization/transcription';
import { organizationMemberEmailNotificationsRouter } from '@api/routes/organization/member-email-notifications';
import { organizationStudentHomeRouter } from '@api/routes/organization/student-home';
import { authMiddleware } from '@api/middlewares/auth';
import { apiKeyMiddleware } from '@api/middlewares/api-key';
import { authOrAutomationKeyMiddleware } from '@api/middlewares/auth-or-automation-key';
import { automationRouter } from '@api/routes/organization/automation';
import { webhooksRouter } from '@api/routes/organization/webhooks';
import {
  claimEarlyAdopterPlan,
  recordEarlyAdopterSubscriptionEvent
} from '@api/services/organization/early-adopter-claim';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { getLMSExercisesService } from '@api/services/exercise';
import { handleError } from '@api/utils/errors';
import {
  fetchOrgLinkInvite,
  getOrCreateLinkInvite,
  inviteTeamMembers,
  toggleOrgLinkInvite
} from '@api/services/organization/invite';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { orgMemberMiddleware } from '@api/middlewares/org-member';
import { orgMemberOrAutomationKeyMiddleware } from '@api/middlewares/org-member-or-automation-key';
import { orgTeamMemberMiddleware } from '@api/middlewares/org-team-member';
import { searchRouter } from '@api/routes/organization/search';
import { tagsRouter } from '@api/routes/organization/tags';
import { widgetsRouter } from '@api/routes/organization/widgets';
import { zValidator } from '@hono/zod-validator';
import { ZLearningPathReorder } from '@cio/utils/validation/learning-path';
import { reorderOrgLearningPaths } from '@api/services/learning-path';
import { ZGetRecommendedCourses } from '@cio/utils/validation/course';
import { studentEmailTemplatesRouter } from '@api/routes/organization/email-templates';

const earlyAdopterClaimRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  message: 'Too many attempts. Please try again later.',
  keyGenerator: (c) => `early_adopter_claim:${c.get('user')?.id ?? 'unknown'}`
});

export const organizationRouter = new Hono()
  /**
   * GET /organization
   * Gets organizations with optional filters
   * Query params: siteName (string, optional), customDomain (string, optional), isCustomDomainVerified (boolean, optional)
   * Server key only: the result spans tenants and carries billing identifiers.
   */
  .get('/', apiKeyMiddleware, zValidator('query', ZGetOrganizations), async (c) => {
    try {
      const filters = c.req.valid('query');
      const organizations = await getOrganizationsWithFilters(filters);

      return c.json(
        {
          success: true,
          data: organizations
        },
        200
      );
    } catch (error) {
      console.error('Error fetching organizations:', error);
      return handleError(c, error, 'Failed to fetch organizations');
    }
  })
  /**
   * GET /organization/first
   * Gets the first organization (for self-hosted single-org mode). Server key only.
   */
  .get('/first', apiKeyMiddleware, async (c) => {
    try {
      const org = await getFirstOrgForSelfHosted();
      return c.json(
        {
          success: true,
          data: org ? [org] : []
        },
        200
      );
    } catch (error) {
      console.error('Error fetching first organization:', error);
      return handleError(c, error, 'Failed to fetch first organization');
    }
  })
  /**
   * GET /organization/team
   * Gets organization team members (non-students)
   * Requires organization admin access
   */
  /**
   * POST /organization/join
   * Idempotently joins the authenticated user to the open organization
   * identified by the `cio-org-id` header. Called after tenant signup or from
   * the explicit Join Academy action; ordinary login never invokes this route.
   */
  .post('/join', authMiddleware, async (c) => {
    try {
      const user = c.get('user')!;
      const orgId = c.req.header('cio-org-id');

      if (!orgId) {
        return c.json({ success: false, error: 'Organization ID is required', code: 'ORG_ID_REQUIRED' }, 400);
      }

      const result = await joinOrganization(user.id, orgId);
      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to join organization');
    }
  })
  .get('/team', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const team = await getOrgTeam(orgId);

      return c.json(
        {
          success: true,
          data: team
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch organization team');
    }
  })
  /**
   * POST /organization/team/invite
   * Invites team members to an organization
   * Requires authentication and admin role
   */
  .post('/team/invite', authMiddleware, orgAdminMiddleware, zValidator('json', ZInviteTeamMembers), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const user = c.get('user')!;
      const { emails, roleId, confirmedStudentEmails } = c.req.valid('json');

      const result = await inviteTeamMembers(orgId, emails, roleId, user.id, confirmedStudentEmails);
      const status = result.requiresConfirmation || result.existingTeamMembers.length > 0 ? 200 : 201;

      return c.json(
        {
          success: true,
          data: result
        },
        status
      );
    } catch (error) {
      return handleError(c, error, 'Failed to invite team members');
    }
  })
  /**
   * GET /organization/link-invite
   * Returns the active link for the requested role (null if none exists)
   */
  .get('/link-invite', authMiddleware, orgAdminMiddleware, zValidator('query', ZGetLinkInvite), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const { roleId } = c.req.valid('query');
      const data = await fetchOrgLinkInvite(orgId, roleId);
      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to fetch link invite');
    }
  })
  /**
   * POST /organization/link-invite
   * Get or create a link for the requested role
   */
  .post('/link-invite', authMiddleware, orgAdminMiddleware, zValidator('json', ZCreateLinkInvite), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const user = c.get('user')!;
      const { roleId } = c.req.valid('json');
      const data = await getOrCreateLinkInvite(orgId, roleId, user.id);
      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to create link invite');
    }
  })
  /**
   * PATCH /organization/link-invite
   * Enable or disable the requested role's link
   */
  .patch('/link-invite', authMiddleware, orgAdminMiddleware, zValidator('json', ZToggleLinkInvite), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const user = c.get('user')!;
      const { roleId, isRevoked } = c.req.valid('json');
      const data = await toggleOrgLinkInvite(orgId, roleId, isRevoked, user.id);
      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to update link invite');
    }
  })
  /**
   * DELETE /organization/team/:memberId
   * Removes a team member from an organization
   * Requires authentication and admin role
   */
  .delete('/team/:memberId', authMiddleware, orgAdminMiddleware, zValidator('param', ZRemoveTeamMember), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const user = c.get('user')!;
      const { memberId } = c.req.valid('param');

      await removeTeamMember(orgId, memberId, user.id);

      return c.json(
        {
          success: true
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to remove team member');
    }
  })
  .patch(
    '/team/:memberId',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZRemoveTeamMember),
    zValidator('json', ZUpdateTeamMemberRole),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const user = c.get('user')!;
        const { memberId } = c.req.valid('param');
        const { roleId } = c.req.valid('json');
        const member = await updateTeamMemberRole(orgId, memberId, roleId, user.id);

        return c.json({ success: true, data: member }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update team member role');
      }
    }
  )
  /**
   * GET /organization/audience
   * Gets organization audience (students)
   * Requires organization admin access
   */
  .get('/audience', authMiddleware, orgAdminMiddleware, zValidator('query', ZGetAudienceQuery), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const query = c.req.valid('query');
      const audience = await getOrgAudience(orgId, query);

      return c.json(
        {
          success: true,
          data: audience.items,
          pagination: audience.pagination,
          query: audience.query
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch organization audience');
    }
  })
  /**
   * GET /organization/audience/export
   * Every row matching the scope, for a client-side export. Not paginated —
   * the caller builds the file in the browser, so it needs the whole set.
   * Requires organization admin access.
   */
  .get('/audience/export', authMiddleware, orgAdminMiddleware, zValidator('query', ZAudienceExportQuery), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const query = c.req.valid('query');
      const rows = await getAudienceExportRows(orgId, query);

      return c.json({ success: true, data: rows }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to build audience export');
    }
  })
  /**
   * GET /organization/audience/bulk-preview
   * Exact count, target hash and sample for a filter-mode bulk action.
   * The hash is what the apply step verifies the admin actually reviewed.
   */
  .get(
    '/audience/bulk-preview',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('query', ZGetAudienceQuery.omit({ page: true, limit: true, sortBy: true, sortOrder: true })),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const filter = c.req.valid('query');
        const preview = await previewBulkAudienceAction(orgId, filter);

        return c.json({ success: true, data: preview }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to preview bulk action');
      }
    }
  )
  /**
   * POST /organization/audience/bulk-action
   * Applies a lifecycle action to a selection or to everyone matching a filter.
   */
  .post(
    '/audience/bulk-action',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZBulkAudienceAction),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const user = c.get('user')!;
        const data = c.req.valid('json');
        const result = await applyBulkAudienceAction(orgId, data, user.id);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to apply bulk action');
      }
    }
  )
  /**
   * GET /organization/audience/bulk-action/:jobId
   * Status of a queued bulk action. Declared before `/audience/:userId/analytics`
   * so a numeric job id cannot be read as a user id.
   */
  .get('/audience/bulk-action/:jobId', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const jobId = c.req.param('jobId');
      const pollCount = Number(c.req.query('pollCount') ?? 0);
      const envelope = await getBulkAudienceActionStatus(orgId, jobId, Number.isFinite(pollCount) ? pollCount : 0);

      return c.json({ success: true, data: envelope }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to read bulk action status');
    }
  })
  /**
   * POST /organization/audience/bulk-action/undo
   * Reverses a bulk action across exactly the members it changed.
   */
  .post(
    '/audience/bulk-action/undo',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZUndoBulkAudienceAction),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const user = c.get('user')!;
        const { undoToken } = c.req.valid('json');
        const result = await undoBulkAudienceAction(orgId, undoToken, user.id);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to undo bulk action');
      }
    }
  )
  /**
   * DELETE /organization/audience/:memberId
   * Removes a student from the organization
   */
  .delete(
    '/audience/:memberId',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZRemoveTeamMember),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const user = c.get('user')!;
        const { memberId } = c.req.valid('param');

        const deleted = await removeAudienceMember(orgId, memberId, user.id);

        return c.json(
          {
            success: true,
            data: deleted
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to remove audience member');
      }
    }
  )
  /**
   * POST /organization/audience/resend-invite
   * Resends a student org invite email (new token; optional course metadata from last invite)
   */
  .post(
    '/audience/resend-invite',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('json', ZAudienceInviteByEmail),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const user = c.get('user')!;
        const data = c.req.valid('json');
        const result = await resendAudienceInvite(orgId, data, user.id);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to resend audience invite');
      }
    }
  )
  /**
   * POST /organization/audience/revoke-invite
   * Revokes an active (non-expired) pending student org invite
   */
  .post(
    '/audience/revoke-invite',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('json', ZAudienceInviteByEmail),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const user = c.get('user')!;
        const data = c.req.valid('json');
        const result = await revokeAudiencePendingInvite(orgId, data, user.id);
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to revoke audience invite');
      }
    }
  )
  /**
   * GET /organization/audience/:userId/analytics
   * Gets user analytics for a specific user in an organization
   * Requires authentication and organization membership
   */
  .get(
    '/audience/:userId/analytics',
    authMiddleware,
    orgTeamMemberMiddleware,
    zValidator('param', ZGetUserAnalytics),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const { userId } = c.req.valid('param');
        const analytics = await getUserAnalytics(userId, orgId);

        return c.json(
          {
            success: true,
            data: analytics
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch user analytics');
      }
    }
  )
  /**
   * GET /organization/landing-page/public
   * Resolves public landing page presentation and active creative template descriptor.
   * No authentication required.
   */
  .get('/landing-page/public', zValidator('query', ZGetPublicLandingPageQuery), async (c) => {
    try {
      const { siteName } = c.req.valid('query');
      const data = await getPublicOrgLandingPageDescriptor(siteName);
      return c.json({ success: true, data });
    } catch (error) {
      return handleError(c, error, 'Failed to resolve landing page presentation');
    }
  })
  .get(
    '/landing-page/plugin-template/preview',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('query', ZPreviewLandingTemplateQuery),
    async (c) => {
      try {
        const organizationId = c.req.header('cio-org-id')!;
        const input = c.req.valid('query');
        const data = await previewOrganizationLandingTemplate({ organizationId, ...input });
        return c.json({ success: true, data });
      } catch (error) {
        return handleError(c, error, 'Failed to preview landing template');
      }
    }
  )
  .post(
    '/landing-page/plugin-template',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZActivateLandingTemplate),
    async (c) => {
      try {
        const user = c.get('user')!;
        const organizationId = c.req.header('cio-org-id')!;
        const input = c.req.valid('json');
        const data = await activateLandingTemplate({
          organizationId,
          actorProfileId: user.id,
          ...input
        });
        return c.json({ success: true, data });
      } catch (error) {
        return handleError(c, error, 'Failed to activate landing template');
      }
    }
  )
  /**
   * GET /organization/courses/public
   * Gets published courses for an organization (public landing page)
   * Query params: siteName (string)
   * No authentication required - returns only published courses
   */
  .get('/courses/public', zValidator('query', ZGetCoursesBySiteName), async (c) => {
    try {
      const { siteName, tags, types, search, pricing, page, limit } = c.req.valid('query');
      const splitParam = (param: string | undefined) =>
        param
          ?.split(',')
          .map((v) => v.trim())
          .filter(Boolean);
      const tagSlugs = splitParam(tags);
      const courseTypes = splitParam(types);
      const pagination = page !== undefined || limit !== undefined ? { page, limit } : undefined;
      const courses = await getPublicCourses(
        siteName,
        tagSlugs?.length ? tagSlugs : undefined,
        courseTypes?.length ? courseTypes : undefined,
        search || undefined,
        pricing || undefined,
        pagination
      );

      return c.json(
        {
          success: true,
          data: courses
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch public courses');
    }
  })
  /**
   * GET /organization/learning-paths/public
   * Gets published learning paths for an organization (public landing page)
   * Query params: siteName (string), search (string, optional), page/limit (optional)
   * No authentication required - returns only published paths
   */
  .get('/learning-paths/public', zValidator('query', ZGetLearningPathsBySiteName), async (c) => {
    try {
      const { siteName, search, page, limit } = c.req.valid('query');
      const pagination = page !== undefined || limit !== undefined ? { page, limit } : undefined;
      const result = await getPublicLearningPaths(siteName, search || undefined, pagination);

      return c.json(
        {
          success: true,
          data: result
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch public learning paths');
    }
  })
  /**
   * GET /organization/landing-page/hero-video/public
   * The org landing page's hero video, signed for anonymous visitors (public route, no authentication)
   */
  .get('/landing-page/hero-video/public', zValidator('query', ZGetLandingHeroVideoBySiteName), async (c) => {
    try {
      const { siteName } = c.req.valid('query');
      const heroVideo = await getPublicLandingHeroVideo(siteName);

      return c.json({ success: true, data: { heroVideo } }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to fetch the landing page hero video');
    }
  })
  /**
   * POST /organization/learning-paths/reorder
   * Sets which published learning paths the landing page and public catalog show first, in order
   * Requires authentication and organization administrator privileges. Automation keys use PUT /public-api/v1/organization/landing-page/featured-learning-paths
   */
  .post(
    '/learning-paths/reorder',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZLearningPathReorder),
    async (c) => {
      try {
        const { learningPaths } = c.req.valid('json');
        const orgId = c.req.header('cio-org-id')!;
        const result = await reorderOrgLearningPaths(orgId, learningPaths);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to reorder learning paths');
      }
    }
  )
  /**
   * POST /organization/courses/reorder
   * Persists the manual display order of organization courses (landing page + public catalog)
   * Requires authentication and organization administrator privileges. Automation keys use PUT /public-api/v1/organization/landing-page/featured-courses
   */
  .post('/courses/reorder', authMiddleware, orgAdminMiddleware, zValidator('json', ZCourseReorder), async (c) => {
    try {
      const { courses } = c.req.valid('json');
      const orgId = c.req.header('cio-org-id')!;

      await reorderOrgCourses(orgId, courses);

      return c.json({ success: true }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to reorder courses');
    }
  })
  /**
   * GET /organization/courses/enrolled
   * Gets enrolled courses for a user in an organization (used in lms)
   * Requires authentication and organization membership
   */
  .get(
    '/courses/enrolled',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('query', ZEnrolledCoursesQuery),
    async (c) => {
      try {
        const user = c.get('user')!;

        const orgId = c.req.header('cio-org-id')!;
        const { nonPathOnly } = c.req.valid('query');
        const result = await getUserEnrolledCourses(orgId, user.id, { nonPathOnly });

        return c.json(
          {
            success: true,
            data: result
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch courses');
      }
    }
  )
  /**
   * GET /organization/enrolled
   * Gets one page of the caller's unfinished courses and learning paths in an organization
   * (used in lms). Each item is `{ kind: 'course' | 'learning_path', data }`. `status`, `kind`
   * and `search` filter the rows, `sort` and `order` order them (most recently active first by
   * default), and `counts` carries the faceted totals.
   * Requires authentication and organization membership
   */
  .get('/enrolled', authMiddleware, orgMemberMiddleware, zValidator('query', ZGetEnrolled), async (c) => {
    try {
      const user = c.get('user')!;
      const orgId = c.req.header('cio-org-id')!;
      const query = c.req.valid('query');

      const { items, total, counts } = await getUserEnrolled(orgId, user.id, query);
      const totalPages = Math.ceil(total / query.limit);

      return c.json(
        {
          success: true,
          data: items,
          pagination: { page: query.page, limit: query.limit, total, totalPages },
          counts
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch enrolled');
    }
  })
  /**
   * GET /organization/certificates
   * Gets one page of the caller's downloadable certificates in an organization, newest first
   * (used in lms Certificates). Each item is `{ kind: 'course' | 'learning_path', data }`.
   * Requires authentication and organization membership
   */
  .get('/certificates', authMiddleware, orgMemberMiddleware, zValidator('query', ZGetEarnedCertificates), async (c) => {
    try {
      const user = c.get('user')!;
      const orgId = c.req.header('cio-org-id')!;
      const query = c.req.valid('query');

      const { items, total } = await getUserEarnedCertificates(orgId, user.id, query);
      const totalPages = Math.ceil(total / query.limit);

      return c.json(
        {
          success: true,
          data: items,
          pagination: { page: query.page, limit: query.limit, total, totalPages }
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch certificates');
    }
  })
  /**
   * GET /organization/courses/recommended
   * Gets recommended courses (published courses user isn't enrolled in) for a user in an organization (used in lms)
   * Requires authentication and organization membership
   */
  .get(
    '/courses/recommended',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('query', ZGetRecommendedCourses),
    async (c) => {
      try {
        const user = c.get('user')!;
        const { limit, page = 1, sort, order } = c.req.valid('query');

        const orgId = c.req.header('cio-org-id')!;
        const { data, total } = await getRecommendedCourses(orgId, user.id, limit, page, sort, order);

        const resolvedLimit = limit ?? total;
        const totalPages = resolvedLimit > 0 ? Math.ceil(total / resolvedLimit) : 1;

        return c.json(
          {
            success: true,
            data,
            pagination: { page, limit: resolvedLimit, total, totalPages }
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch recommended courses');
      }
    }
  )
  /**
   * GET /organization/learning-paths/recommended
   * Gets published learning paths the caller has not joined (finished paths count as joined and are left out), newest first
   * (used in lms Explore and Home). `catalogTotal` counts every published path, joined or not.
   * Query params: search, page, limit
   * Requires authentication and organization membership
   */
  .get(
    '/learning-paths/recommended',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('query', ZGetRecommendedLearningPaths),
    async (c) => {
      try {
        const user = c.get('user')!;
        const orgId = c.req.header('cio-org-id')!;
        const query = c.req.valid('query');

        const { data, pagination, catalogTotal } = await getRecommendedLearningPaths(orgId, user.id, query);

        return c.json(
          {
            success: true,
            data,
            pagination,
            catalogTotal
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch recommended learning paths');
      }
    }
  )
  /**
   * GET /organization/nav-counts
   * Lightweight unfiltered totals for org sidebar items (courses, cohorts, media, tags, audience)
   */
  .get('/nav-counts', authMiddleware, orgMemberMiddleware, async (c) => {
    try {
      const user = c.get('user')!;
      const orgId = c.get('orgId');
      const userRole = c.get('userRole');

      if (!orgId) {
        return c.json(
          {
            success: false,
            error: 'Organization context not available',
            code: 'ORG_CONTEXT_MISSING'
          },
          500
        );
      }

      const data = await getOrganizationNavCounts(orgId, user.id, userRole ?? ROLE.ADMIN);

      return c.json(
        {
          success: true,
          data
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch organization nav counts');
    }
  })
  /**
   * GET /organization/courses
   * Gets courses for an organization with role-based filtering (used in dashboard)
   * Requires authentication and organization membership
   */
  .get(
    '/courses',
    authOrAutomationKeyMiddleware,
    orgMemberOrAutomationKeyMiddleware(['course:read']),
    zValidator('query', ZGetOrganizationCoursesQuery),
    async (c) => {
      try {
        const user = c.get('user');
        const orgId = c.get('orgId');
        const userRole = c.get('userRole');
        const automationKey = c.get('automationKey');
        const query = c.req.valid('query');

        if (!orgId) {
          return c.json(
            {
              success: false,
              error: 'Organization context not available',
              code: 'ORG_CONTEXT_MISSING'
            },
            500
          );
        }

        if (automationKey?.type === 'mcp') {
          await assertMcpAutomationUsageAllowed(automationKey, 'list_org_courses');
        }

        const result = await getOrganizationCourses(
          orgId,
          user?.id ?? automationKey?.createdByProfileId ?? '',
          userRole ?? ROLE.ADMIN,
          query
        );

        if (automationKey?.type === 'mcp') {
          await recordMcpAutomationUsage(automationKey, 'list_org_courses', {
            tags: query.tags,
            search: query.search,
            page: query.page,
            limit: query.limit
          });
        }

        return c.json(
          {
            success: true,
            data: result.items,
            pagination: result.pagination,
            query: result.query
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to fetch courses');
      }
    }
  )
  /**
   * GET /organization/setup
   * Gets setup data for an organization (courses, lessons, exercises, org info)
   * Query params: siteName (string)
   */
  .get('/setup', zValidator('query', ZGetOrgSetup), async (c) => {
    try {
      const { siteName } = c.req.valid('query');
      const setupData = await getOrgSetupData(siteName);

      return c.json(
        {
          success: true,
          data: setupData
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch setup data');
    }
  })
  /**
   * POST /organization/plan
   * Creates a new organization plan
   * Requires a server API key
   */
  .post('/plan', apiKeyMiddleware, zValidator('json', ZCreateOrgPlan), async (c) => {
    try {
      const data = c.req.valid('json');
      const plan = await createOrgPlan(data);

      return c.json(
        {
          success: true,
          data: plan
        },
        201
      );
    } catch (error) {
      return handleError(c, error, 'Failed to create organization plan');
    }
  })
  /**
   * POST /organization/plan/activate
   * Activates an existing organization plan or creates it when the initial
   * subscription event arrived before payment became active.
   * Requires a server API key
   */
  .post('/plan/activate', apiKeyMiddleware, zValidator('json', ZCreateOrgPlan), async (c) => {
    try {
      const data = c.req.valid('json');
      const plan = await activateOrgPlan(data);

      return c.json(
        {
          success: true,
          data: plan
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to activate organization plan');
    }
  })
  /**
   * PUT /organization/plan
   * Updates an organization plan by subscription ID
   * Requires a server API key
   */
  .put('/plan', apiKeyMiddleware, zValidator('json', ZUpdateOrgPlan), async (c) => {
    try {
      const { subscriptionId, payload } = c.req.valid('json');
      const plan = await updateOrgPlan(subscriptionId, payload);

      return c.json(
        {
          success: true,
          data: plan
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to update organization plan');
    }
  })
  /**
   * POST /organization/plan/early-adopter-event
   * Records a Polar subscription event for an Early Adopter purchase made without an account.
   * Requires a server API key
   */
  .post(
    '/plan/early-adopter-event',
    apiKeyMiddleware,
    zValidator('json', ZEarlyAdopterSubscriptionEvent),
    async (c) => {
      try {
        const data = c.req.valid('json');
        await recordEarlyAdopterSubscriptionEvent(data);

        return c.json({ success: true, data: { recorded: true } }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to record early adopter purchase');
      }
    }
  )
  /**
   * POST /organization/plan/claim
   * Connects a paid Early Adopter subscription to the organization in the cio-org-id header.
   * Requires an organization admin session
   */
  .post(
    '/plan/claim',
    authMiddleware,
    orgAdminMiddleware,
    earlyAdopterClaimRateLimit,
    zValidator('json', ZClaimEarlyAdopterPlan),
    async (c) => {
      try {
        const user = c.get('user')!;
        const orgId = c.req.header('cio-org-id')!;
        const { token } = c.req.valid('json');
        const result = await claimEarlyAdopterPlan(user.id, orgId, token);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to claim early adopter plan');
      }
    }
  )
  /**
   * POST /organization/plan/past-due
   * Records a failed subscription payment and emails the org admins on the first failure
   * Requires a server API key
   */
  .post('/plan/past-due', apiKeyMiddleware, zValidator('json', ZMarkOrgPlanPastDue), async (c) => {
    try {
      const { subscriptionId, payload } = c.req.valid('json');
      const plan = await markOrgPlanPastDue(subscriptionId, payload);

      return c.json({ success: true, data: plan }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to record failed payment');
    }
  })
  /**
   * POST /organization/plan/cancel
   * Cancels an organization plan by subscription ID
   * Requires a server API key
   */
  .post('/plan/cancel', apiKeyMiddleware, zValidator('json', ZCancelOrgPlan), async (c) => {
    try {
      const { subscriptionId, payload } = c.req.valid('json');
      const plan = await cancelOrgPlan(subscriptionId, payload);

      return c.json(
        {
          success: true,
          data: plan
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to cancel organization plan');
    }
  })
  /**
   * POST /organization
   * Creates a new organization with the current user as owner
   * Requires authentication
   */
  .post('/', authMiddleware, zValidator('json', ZCreateOrganization), async (c) => {
    try {
      const user = c.get('user')!;
      const data = c.req.valid('json');

      const result = await createOrg(user.id, data);

      return c.json(
        {
          success: true,
          data: result
        },
        201
      );
    } catch (error) {
      return handleError(c, error, 'Failed to create organization');
    }
  })
  /**
   * PUT /organization
   * Updates an organization (name, avatarUrl)
   * Requires authentication
   */
  .put('/', authMiddleware, orgAdminMiddleware, zValidator('json', ZUpdateOrganization), async (c) => {
    try {
      console.log(c.req.valid('json'));
      const orgId = c.req.header('cio-org-id')!;

      const data = c.req.valid('json') as Partial<TOrganization>;
      const heroVideo = getLandingHeroVideo(data.landingpage) as THeroVideo | null | undefined;
      await assertHeroVideoInOrg(heroVideo, orgId);

      const organization = await updateOrg(orgId, data);

      return c.json(
        {
          success: true,
          data: organization
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to update organization');
    }
  })
  /**
   * GET /organization/:orgId/exercises/lms
   * Gets exercises with submissions for a student in an organization
   * Returns exercises from unlocked lessons in courses where the student is a member
   * Requires authentication and organization membership
   */
  .get('/:orgId/exercises/lms', authMiddleware, zValidator('param', ZLMSExercisesParam), async (c) => {
    try {
      const { orgId } = c.req.valid('param');
      const user = c.get('user')!;

      // Check org membership manually since middleware expects header
      const { getUserOrgRole } = await import('@cio/db/queries/organization');
      const roleId = await getUserOrgRole(orgId, user.id);
      if (roleId === null) {
        return c.json(
          {
            success: false,
            error: 'UNAUTHORIZED',
            code: 'UNAUTHORIZED'
          },
          403
        );
      }

      const exercises = await getLMSExercisesService(user.id, orgId);

      return c.json(
        {
          success: true,
          data: exercises
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to fetch LMS exercises');
    }
  })
  /**
   * POST /organization/audience/import
   * Imports users into the organization as students with optional course assignment
   * Requires authentication and admin role
   */
  .post(
    '/audience/import',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZImportAudienceMembers),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const user = c.get('user')!;
        const data = c.req.valid('json');

        const result = await importAudienceMembers(orgId, data, user.id);

        return c.json(
          {
            success: true,
            data: result
          },
          201
        );
      } catch (error) {
        return handleError(c, error, 'Failed to import audience members');
      }
    }
  )
  /**
   * POST /organization/audience/assign-courses
   * Assigns existing audience members to one or more courses
   * Requires authentication and admin role
   */
  .post(
    '/audience/assign-courses',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZAssignAudienceCourses),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const data = c.req.valid('json');

        const result = await assignAudienceToCourses(orgId, data, 'dashboard', c.get('user')?.id ?? null);

        return c.json(
          {
            success: true,
            data: result
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to assign audience to courses');
      }
    }
  )
  .route('/automation', automationRouter)
  .route('/webhooks', webhooksRouter)
  .route('/email-templates', studentEmailTemplatesRouter)
  .route('/search', searchRouter)
  .route('/tags', tagsRouter)
  .route('/widgets', widgetsRouter)
  .route('/assets', assetsRouter)
  .route('/ai-tutor', organizationAiTutorRouter)
  .route('/transcription', organizationTranscriptionRouter)
  .route('/student-home', organizationStudentHomeRouter)
  .route('/member/email-notifications', organizationMemberEmailNotificationsRouter);
