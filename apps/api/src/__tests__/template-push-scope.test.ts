import { beforeEach, describe, expect, it, vi } from 'vitest';

const { PLATFORM_ORG_ID, OWNER_ORG_ID, mocks } = vi.hoisted(() => ({
  PLATFORM_ORG_ID: 'platform-org',
  OWNER_ORG_ID: 'owner-org',
  mocks: {
    getCourseById: vi.fn(),
    getCourseOrganizationId: vi.fn(),
    listTemplateLinkedCopies: vi.fn(),
    getOrganizationFamilyRootId: vi.fn(),
    notifyTemplateShared: vi.fn()
  }
}));

vi.mock('@db/queries', () => ({
  getCourseById: mocks.getCourseById,
  getCourseOrganizationId: mocks.getCourseOrganizationId,
  listTemplateLinkedCopies: mocks.listTemplateLinkedCopies,
  canReadLinkedTemplate: vi.fn(),
  lockCourseForUpdate: vi.fn(),
  listTemplateSettingSync: vi.fn().mockResolvedValue([]),
  getCourseSectionsByCourseId: vi.fn().mockResolvedValue([]),
  getLessonsByCourseId: vi.fn().mockResolvedValue([]),
  getLessonLanguagesByLessonIds: vi.fn().mockResolvedValue([]),
  getExercisesByCourseId: vi.fn().mockResolvedValue([]),
  getActivitiesByCourseId: vi.fn().mockResolvedValue([]),
  listCurrentPackageVersionsForActivities: vi.fn().mockResolvedValue([]),
  getExerciseSectionsByExerciseIds: vi.fn().mockResolvedValue([]),
  getQuestionsByExerciseIds: vi.fn().mockResolvedValue([]),
  getOptionsByQuestionIds: vi.fn().mockResolvedValue([]),
  countSubmissionsByExerciseIds: vi.fn().mockResolvedValue(new Map())
}));

vi.mock('@db/drizzle', () => ({ db: {} }));
vi.mock('@cio/db/queries/account', () => ({ getOrganizationFamilyRootId: mocks.getOrganizationFamilyRootId }));
vi.mock('@api/services/course/template-sharing-notify', () => ({ notifyTemplateShared: mocks.notifyTemplateShared }));
vi.mock('@cio/core/config/env', () => ({ env: { PLATFORM_TEMPLATES_ORG_ID: PLATFORM_ORG_ID } }));

import { ErrorCodes } from '@api/utils/errors';
import { previewTemplatePush, pushTemplateUpdates } from '@api/services/course/template-sync';

const TEMPLATE_ID = 'template-1';

describe('template push scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCourseById.mockResolvedValue([{ id: TEMPLATE_ID, title: 'T', status: 'ACTIVE', isTemplate: true }]);
    mocks.getOrganizationFamilyRootId.mockResolvedValue(OWNER_ORG_ID);
    mocks.listTemplateLinkedCopies.mockResolvedValue([]);
  });

  it('refuses to preview or push a platform template', async () => {
    mocks.getCourseOrganizationId.mockResolvedValue(PLATFORM_ORG_ID);

    await expect(previewTemplatePush(TEMPLATE_ID, PLATFORM_ORG_ID)).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN
    });
    await expect(
      pushTemplateUpdates(TEMPLATE_ID, PLATFORM_ORG_ID, { userId: 'user-1', name: 'Platform' })
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
    expect(mocks.listTemplateLinkedCopies).not.toHaveBeenCalled();
  });

  it("only lists copies inside the template owner's account", async () => {
    mocks.getCourseOrganizationId.mockResolvedValue(OWNER_ORG_ID);

    await previewTemplatePush(TEMPLATE_ID, OWNER_ORG_ID);

    expect(mocks.listTemplateLinkedCopies).toHaveBeenCalledWith(TEMPLATE_ID, OWNER_ORG_ID);
  });

  it('emails nobody when no copy was updated', async () => {
    mocks.getCourseOrganizationId.mockResolvedValue(OWNER_ORG_ID);

    const result = await pushTemplateUpdates(TEMPLATE_ID, OWNER_ORG_ID, { userId: 'user-1', name: 'Owner' });

    expect(result).toEqual({ updated: [], skipped: [], failed: 0 });
    expect(mocks.notifyTemplateShared).not.toHaveBeenCalled();
  });
});
