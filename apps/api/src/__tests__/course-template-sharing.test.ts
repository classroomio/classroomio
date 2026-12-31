import { beforeEach, describe, expect, it, vi } from 'vitest';

const { PLATFORM_ORG_ID, mocks } = vi.hoisted(() => ({
  PLATFORM_ORG_ID: 'platform-org',
  mocks: {
    getCourseById: vi.fn(),
    getCourseOrganizationId: vi.fn(),
    listOrgTemplateCards: vi.fn(),
    listGlobalTemplateCards: vi.fn(),
    listAccountTemplateCards: vi.fn(),
    listUsableTemplateCards: vi.fn(),
    setCourseTemplateShareScope: vi.fn(),
    getOrganizationFamilyRootId: vi.fn(),
    notifyTemplateShared: vi.fn(),
    countOrgTemplates: vi.fn(),
    getActiveOrganizationPlan: vi.fn(),
    templateLimitOverride: { value: undefined as number | undefined }
  }
}));

vi.mock('@db/queries', async () => {
  const access = await vi.importActual<typeof import('@db/queries/course/template-access')>(
    '@db/queries/course/template-access'
  );

  return {
    canUseCourseTemplate: access.canUseCourseTemplate,
    isAccountSharedCourseTemplate: access.isAccountSharedCourseTemplate,
    countCourseStudents: vi.fn(),
    countOrgTemplates: mocks.countOrgTemplates,
    getCourseById: mocks.getCourseById,
    getCourseOrganizationId: mocks.getCourseOrganizationId,
    getCourseSectionsByCourseId: vi.fn().mockResolvedValue([]),
    getExercisesByCourseId: vi.fn().mockResolvedValue([]),
    getActivitiesByCourseId: vi.fn().mockResolvedValue([]),
    getLessonsByCourseId: vi.fn().mockResolvedValue([]),
    getQuestionsByExerciseIds: vi.fn().mockResolvedValue([]),
    listAccountTemplateCards: mocks.listAccountTemplateCards,
    listGlobalTemplateCards: mocks.listGlobalTemplateCards,
    listOrgTemplateCards: mocks.listOrgTemplateCards,
    listUsableTemplateCards: mocks.listUsableTemplateCards,
    listTemplateHighlights: vi.fn().mockResolvedValue([]),
    lockOrganizationForUpdate: vi.fn(),
    setCourseTemplateShareScope: mocks.setCourseTemplateShareScope,
    updateCourse: vi.fn()
  };
});

vi.mock('@db/drizzle', () => ({
  db: { transaction: vi.fn((run: (tx: unknown) => unknown) => run({ tx: true })) }
}));

vi.mock('@cio/db/queries/account', () => ({
  getOrganizationFamilyRootId: mocks.getOrganizationFamilyRootId,
  listOrganizationsForAccount: vi.fn().mockResolvedValue([])
}));

vi.mock('@cio/core/services/organization/effective-limits', () => ({
  getEffectiveOrgLimits: async (orgId: string) => {
    const plan = await mocks.getActiveOrganizationPlan(orgId);
    const planLimit = getPlanLimit('templates', plan?.planName);

    return {
      planName: plan?.planName ?? null,
      limits: { templates: { limit: mocks.templateLimitOverride.value ?? planLimit } }
    };
  }
}));

vi.mock('@cio/db/queries/organization', () => ({
  getActiveOrganizationPlan: mocks.getActiveOrganizationPlan,
  getOrganizationMemberRoleId: vi.fn()
}));

vi.mock('@cio/core/config/env', () => ({ env: { PLATFORM_TEMPLATES_ORG_ID: PLATFORM_ORG_ID } }));
vi.mock('@cio/core/utils/redis/org-stats-cache', () => ({ invalidateOrgStats: vi.fn() }));
vi.mock('@cio/core/services/course/landing-page', () => ({
  generateUniqueCourseSlug: vi.fn(async (slug: string) => slug)
}));
vi.mock('@cio/core/services/posthog', () => ({ capturePlanLimitReached: vi.fn() }));
vi.mock('@api/services/course/clone', () => ({ cloneCourse: vi.fn() }));
vi.mock('@api/services/course/template-sharing-notify', () => ({
  notifyTemplateShared: mocks.notifyTemplateShared
}));

import { PLAN } from '@cio/utils/plans/constants';
import { getPlanLimit } from '@cio/utils/plans';
import { listAvailableTemplates, listCourseTemplates, setTemplateSharing } from '@api/services/course/course-template';

const PRIMARY_ORG_ID = 'primary-org';
const CHILD_ORG_ID = 'child-org';
const TEMPLATE_ID = '11111111-1111-4111-8111-111111111111';

const card = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  title: id,
  description: '',
  type: null,
  bannerImage: null,
  createdAt: null,
  templateShareScope: 'ORGANIZATION' as const,
  lastUsedAt: null,
  ...overrides
});

const templateRow = (overrides: Record<string, unknown> = {}) => ({
  id: TEMPLATE_ID,
  title: 'Onboarding',
  updatedAt: '2026-12-20T09:00:00.000Z',
  isTemplate: true,
  publicForAll: false,
  templateShareScope: 'ORGANIZATION',
  status: 'ACTIVE',
  ...overrides
});

describe('course template sharing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationFamilyRootId.mockResolvedValue(PRIMARY_ORG_ID);
    mocks.getCourseById.mockResolvedValue([templateRow()]);
    mocks.getCourseOrganizationId.mockResolvedValue(PRIMARY_ORG_ID);
    mocks.listOrgTemplateCards.mockResolvedValue([card('own-template')]);
    mocks.listGlobalTemplateCards.mockResolvedValue([]);
    mocks.listAccountTemplateCards.mockResolvedValue([]);
    mocks.listUsableTemplateCards.mockResolvedValue({ items: [], total: 0 });
    mocks.setCourseTemplateShareScope.mockResolvedValue({ id: TEMPLATE_ID, templateShareScope: 'ACCOUNT' });
    mocks.countOrgTemplates.mockResolvedValue(0);
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: PLAN.EARLY_ADOPTER });
  });

  describe('listCourseTemplates', () => {
    it('groups templates another organization shared with the publisher named', async () => {
      mocks.listAccountTemplateCards.mockResolvedValue([
        card('shared-template', {
          templateShareScope: 'ACCOUNT',
          sourceOrganizationId: CHILD_ORG_ID,
          sourceOrganizationName: 'Brightpath Kids',
          sourceOrganizationAvatarUrl: 'https://cdn.test/logo.png'
        })
      ]);

      const result = await listCourseTemplates(PRIMARY_ORG_ID);

      expect(result.account).toEqual([
        expect.objectContaining({
          id: 'shared-template',
          sourceOrg: {
            id: CHILD_ORG_ID,
            name: 'Brightpath Kids',
            avatarUrl: 'https://cdn.test/logo.png'
          }
        })
      ]);
      expect(result.account[0]).not.toHaveProperty('sourceOrganizationId');
      expect(result.org.map((item) => item.id)).toEqual(['own-template']);
    });

    it('asks for the family of the calling organization', async () => {
      await listCourseTemplates(CHILD_ORG_ID);

      expect(mocks.listAccountTemplateCards).toHaveBeenCalledWith(PRIMARY_ORG_ID, CHILD_ORG_ID);
    });
  });

  describe('setTemplateSharing', () => {
    const actor = { userId: 'user-1', name: 'Rotimi' };

    it('publishes a template to the account and emails the other organizations', async () => {
      const result = await setTemplateSharing(TEMPLATE_ID, PRIMARY_ORG_ID, 'ACCOUNT', actor);

      expect(result).toEqual({ id: TEMPLATE_ID, shareScope: 'ACCOUNT' });
      expect(mocks.setCourseTemplateShareScope).toHaveBeenCalledWith(TEMPLATE_ID, 'ACCOUNT');
      expect(mocks.notifyTemplateShared).toHaveBeenCalledWith(
        expect.objectContaining({ templateId: TEMPLATE_ID, sourceOrgId: PRIMARY_ORG_ID, action: 'shared' })
      );
    });

    it('does not email when the scope is unchanged', async () => {
      mocks.getCourseById.mockResolvedValue([templateRow({ templateShareScope: 'ACCOUNT' })]);
      mocks.setCourseTemplateShareScope.mockResolvedValue({ id: TEMPLATE_ID, templateShareScope: 'ACCOUNT' });

      await setTemplateSharing(TEMPLATE_ID, PRIMARY_ORG_ID, 'ACCOUNT', actor);

      expect(mocks.notifyTemplateShared).not.toHaveBeenCalled();
    });

    it('withdraws with the unshared action', async () => {
      mocks.getCourseById.mockResolvedValue([templateRow({ templateShareScope: 'ACCOUNT' })]);
      mocks.setCourseTemplateShareScope.mockResolvedValue({ id: TEMPLATE_ID, templateShareScope: 'ORGANIZATION' });

      await setTemplateSharing(TEMPLATE_ID, PRIMARY_ORG_ID, 'ORGANIZATION', actor);

      expect(mocks.notifyTemplateShared).toHaveBeenCalledWith(expect.objectContaining({ action: 'unshared' }));
    });

    it('refuses a course that is not a template', async () => {
      mocks.getCourseById.mockResolvedValue([templateRow({ isTemplate: false })]);

      await expect(setTemplateSharing(TEMPLATE_ID, PRIMARY_ORG_ID, 'ACCOUNT', actor)).rejects.toMatchObject({
        statusCode: 400
      });
      expect(mocks.setCourseTemplateShareScope).not.toHaveBeenCalled();
    });

    it('refuses a template owned by another organization', async () => {
      mocks.getCourseOrganizationId.mockResolvedValue(CHILD_ORG_ID);

      await expect(setTemplateSharing(TEMPLATE_ID, PRIMARY_ORG_ID, 'ACCOUNT', actor)).rejects.toMatchObject({
        statusCode: 404
      });
    });
  });

  describe('listAvailableTemplates', () => {
    it('pages the templates the organization can start from', async () => {
      mocks.listUsableTemplateCards.mockResolvedValue({
        items: [{ id: TEMPLATE_ID, title: 'Onboarding', description: 'Day one', type: 'SELF_PACED' }],
        total: 41
      });

      const result = await listAvailableTemplates(CHILD_ORG_ID, { page: 2, limit: 20, search: 'onboard' });

      expect(mocks.listUsableTemplateCards).toHaveBeenCalledWith({
        familyRootId: PRIMARY_ORG_ID,
        requesterOrgId: CHILD_ORG_ID,
        platformOrgId: PLATFORM_ORG_ID,
        search: 'onboard',
        page: 2,
        limit: 20
      });
      expect(result.pagination).toEqual({ page: 2, limit: 20, total: 41, totalPages: 3 });
    });
  });
});
