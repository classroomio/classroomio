import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@api/utils/errors';

const mocks = vi.hoisted(() => ({
  resolveLearningPath: vi.fn(),
  listOrgLearningPaths: vi.fn(),
  getLearningPathDetail: vi.fn(),
  createLearningPathService: vi.fn(),
  updateLearningPathService: vi.fn(),
  deleteLearningPathService: vi.fn(),
  listLearningPathMembers: vi.fn(),
  addCoursesToPathService: vi.fn(),
  removeCourseFromPathService: vi.fn(),
  reorderPathCoursesService: vi.fn(),
  listLearningPathCourses: vi.fn(),
  getOrganizationMemberRoleId: vi.fn(),
  getMemberByPathAndProfile: vi.fn(),
  isTutorAssigned: vi.fn(),
  getMemberById: vi.fn(),
  getBulkPathEnrollmentStatus: vi.fn(),
  listAddablePathCoursesService: vi.fn(),
  addPathMembersService: vi.fn(),
  getPathMemberDetailService: vi.fn(),
  updatePathMemberRoleService: vi.fn(),
  removePathMemberService: vi.fn(),
  getPathAnalyticsService: vi.fn(),
  fetchInviteLinkForResource: vi.fn(),
  getOrCreateInviteLinkForResource: vi.fn(),
  toggleInviteLinkForResource: vi.fn(),
  listLearningPathCertificatesService: vi.fn(),
  assembleLearningPathMemberCertificateRender: vi.fn(),
  generateCertificatePdf: vi.fn(),
  generateCertificatePng: vi.fn(),
  getLearningPathTagsByPathIds: vi.fn(),
  updatePathCourseService: vi.fn(),
  addPathEnrollmentRuleService: vi.fn(),
  listPathEnrollmentRulesService: vi.fn(),
  removePathEnrollmentRuleService: vi.fn(),
  setLearningPathTagsService: vi.fn()
}));

vi.mock('@api/services/learning-path/learning-path', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@api/services/learning-path/learning-path')>();

  return {
    ...actual,
    resolveLearningPath: mocks.resolveLearningPath,
    listOrgLearningPaths: mocks.listOrgLearningPaths,
    getLearningPathDetail: mocks.getLearningPathDetail,
    createLearningPathService: mocks.createLearningPathService,
    updateLearningPathService: mocks.updateLearningPathService,
    updateLearningPathSettingsService: mocks.updateLearningPathService,
    deleteLearningPathService: mocks.deleteLearningPathService,
    getBulkPathEnrollmentStatus: mocks.getBulkPathEnrollmentStatus
  };
});

vi.mock('@api/services/learning-path/course-management', () => ({
  addCoursesToPathService: mocks.addCoursesToPathService,
  removeCourseFromPathService: mocks.removeCourseFromPathService,
  reorderPathCoursesService: mocks.reorderPathCoursesService,
  listAddablePathCoursesService: mocks.listAddablePathCoursesService,
  updatePathCourseService: mocks.updatePathCourseService
}));

vi.mock('@api/services/learning-path/enrollment-rules', () => ({
  addPathEnrollmentRuleService: mocks.addPathEnrollmentRuleService,
  listPathEnrollmentRulesService: mocks.listPathEnrollmentRulesService,
  removePathEnrollmentRuleService: mocks.removePathEnrollmentRuleService
}));

vi.mock('@api/services/learning-path/tags', () => ({
  setLearningPathTagsService: mocks.setLearningPathTagsService
}));

vi.mock('@api/services/learning-path/member-management', () => ({
  addPathMembersService: mocks.addPathMembersService,
  getPathMemberDetailService: mocks.getPathMemberDetailService,
  listPathMembersService: (pathId: string, _userId: string, _orgRoles: unknown, options: unknown) =>
    mocks.listLearningPathMembers(pathId, options),
  updatePathMemberRoleService: mocks.updatePathMemberRoleService,
  removePathMemberService: mocks.removePathMemberService,
  getPathAnalyticsService: mocks.getPathAnalyticsService
}));

vi.mock('@api/services/invite-link', () => ({
  fetchInviteLinkForResource: mocks.fetchInviteLinkForResource,
  getOrCreateInviteLinkForResource: mocks.getOrCreateInviteLinkForResource,
  toggleInviteLinkForResource: mocks.toggleInviteLinkForResource
}));

vi.mock('@api/services/learning-path/certificate', () => ({
  listLearningPathCertificatesService: mocks.listLearningPathCertificatesService,
  assembleLearningPathMemberCertificateRender: mocks.assembleLearningPathMemberCertificateRender
}));

vi.mock('@api/utils/certificate', () => ({
  generateCertificatePdf: mocks.generateCertificatePdf,
  generateCertificatePng: mocks.generateCertificatePng
}));

vi.mock('@cio/db/queries/learning-path', () => ({
  listLearningPathCourses: mocks.listLearningPathCourses,
  listLearningPathMembers: mocks.listLearningPathMembers,
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile,
  isTutorAssigned: mocks.isTutorAssigned,
  getMemberById: mocks.getMemberById,
  getLearningPathTagsByPathIds: mocks.getLearningPathTagsByPathIds
}));

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationMemberRoleId: mocks.getOrganizationMemberRoleId
}));

import {
  addCoursesToPublicApiLearningPathService,
  createPublicApiLearningPathService,
  deletePublicApiLearningPathService,
  getLearningPathService,
  listLearningPathsService,
  removeCourseFromPublicApiPathService,
  reorderPublicApiPathCoursesService,
  updatePublicApiLearningPathService,
  updatePublicApiPathCourseService,
  addPublicApiLearningPathEnrollmentRuleService,
  removePublicApiLearningPathEnrollmentRuleService,
  setPublicApiLearningPathTagsService
} from '../learning-paths';
import {
  addPublicApiLearningPathMembersService,
  createPublicApiLearningPathInviteLinkService,
  downloadPublicApiLearningPathCertificateService,
  getPublicApiLearningPathAnalyticsService,
  getPublicApiLearningPathBulkEnrollmentService,
  getPublicApiLearningPathInviteLinkService,
  getPublicApiLearningPathMemberService,
  listPublicApiAvailablePathCoursesService,
  listPublicApiLearningPathCertificatesService,
  removePublicApiLearningPathMemberService,
  setPublicApiLearningPathInviteLinkRevokedService,
  updatePublicApiLearningPathMemberRoleService
} from '../learning-paths';
import { listPublicApiLearningPathMembersService } from '../learning-paths/members';

const ORG_ID = '11111111-1111-1111-1111-111111111111';
const PATH_ID = '22222222-2222-2222-2222-222222222222';
const MEMBER_ID = '44444444-4444-4444-4444-444444444444';
const PROFILE_ID = '55555555-5555-5555-5555-555555555555';
const STUDENT_MEMBER = {
  id: MEMBER_ID,
  learningPathId: PATH_ID,
  profileId: PROFILE_ID,
  roleId: ROLE.STUDENT,
  removedAt: null
};

describe('v1 learning path services', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveLearningPath.mockResolvedValue({ id: PATH_ID, organizationId: ORG_ID, name: 'Path' });
    mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.ADMIN);
    mocks.getMemberByPathAndProfile.mockResolvedValue(null);
    mocks.getMemberById.mockResolvedValue(STUDENT_MEMBER);
    mocks.getLearningPathTagsByPathIds.mockImplementation(
      async (pathIds: string[]) => new Map(pathIds.map((id) => [id, []]))
    );
    mocks.getLearningPathDetail.mockImplementation(async () => {
      const courses = await mocks.listLearningPathCourses();

      return {
        id: PATH_ID,
        organizationId: ORG_ID,
        courses,
        certificatesIssued: 0,
        totalStudents: 0
      };
    });
  });

  it('lists paths with the key creator real role', async () => {
    mocks.listOrgLearningPaths.mockResolvedValue({
      data: [{ id: PATH_ID }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 }
    });

    const result = await listLearningPathsService(ORG_ID, 'actor-1', {
      page: 1,
      limit: 20,
      status: 'published',
      enrollment: '50+',
      completion: 'high',
      sort: 'courses',
      order: 'asc'
    });

    expect(mocks.getOrganizationMemberRoleId).toHaveBeenCalledWith(ORG_ID, 'actor-1');
    expect(mocks.listOrgLearningPaths).toHaveBeenCalledWith(
      ORG_ID,
      'actor-1',
      { [ORG_ID]: ROLE.ADMIN },
      {
        page: 1,
        limit: 20,
        search: undefined,
        status: 'published',
        enrollment: '50+',
        completion: 'high',
        sort: 'courses',
        order: 'asc'
      }
    );
    expect(result.data).toHaveLength(1);
  });

  it('returns detail with ordered course ids and the dashboard counts', async () => {
    mocks.listLearningPathCourses.mockResolvedValue([
      { id: 'pc-1', courseId: 'c-1', order: 0, visibility: 'active' },
      { id: 'pc-2', courseId: 'c-2', order: 1, visibility: 'active' }
    ]);

    const result = await getLearningPathService(ORG_ID, 'actor-1', { pathId: PATH_ID });

    expect(mocks.getLearningPathDetail).toHaveBeenCalledWith(PATH_ID, 'actor-1', { [ORG_ID]: ROLE.ADMIN });
    expect(result.courseIds).toEqual(['c-1', 'c-2']);
    expect(result.courses).toHaveLength(2);
    expect(result).toMatchObject({ certificatesIssued: 0, totalStudents: 0 });
  });

  it('returns detail with the order learners see, keeping hidden courses for staff', async () => {
    mocks.listLearningPathCourses.mockResolvedValue([
      { id: 'pc-1', courseId: 'c-1', order: 0, visibility: 'active' },
      { id: 'pc-2', courseId: 'c-2', order: 1, visibility: 'hidden' },
      { id: 'pc-3', courseId: 'c-3', order: 2, visibility: 'active' }
    ]);
    mocks.getLearningPathTagsByPathIds.mockResolvedValue(new Map([[PATH_ID, [{ id: 't-1', name: 'Sales' }]]]));

    const result = await getLearningPathService(ORG_ID, 'actor-1', { pathId: PATH_ID });

    expect(result.courseIds).toEqual(['c-1', 'c-3']);
    expect(result.courses).toHaveLength(3);
    expect(result.tags).toEqual([{ id: 't-1', name: 'Sales' }]);
  });

  it('passes the v2 path settings through on update', async () => {
    mocks.updateLearningPathService.mockResolvedValue({ id: PATH_ID, name: 'Renamed' });
    const payload = { name: 'Renamed', isPaused: true, isPrivate: true, replacesCourseCertificates: true };

    await updatePublicApiLearningPathService(ORG_ID, 'actor-1', { pathId: PATH_ID }, payload);

    expect(mocks.updateLearningPathService).toHaveBeenCalledWith(
      PATH_ID,
      'actor-1',
      payload,
      { [ORG_ID]: ROLE.ADMIN },
      { eventSource: 'public_api', publishCourses: true }
    );
  });

  it('sets course rules, groups and tags on org paths only', async () => {
    const courseId = '33333333-3333-3333-3333-333333333333';
    const ruleId = '66666666-6666-6666-6666-666666666666';
    const adminRoles = { [ORG_ID]: ROLE.ADMIN };
    const coursePayload = { requirement: { kind: 'none' as const }, isActive: false };

    await updatePublicApiPathCourseService(ORG_ID, 'actor-1', { pathId: PATH_ID, courseId }, coursePayload);
    await addPublicApiLearningPathEnrollmentRuleService(
      ORG_ID,
      'actor-1',
      { pathId: PATH_ID },
      { kind: 'ALL_LEARNERS' }
    );
    await removePublicApiLearningPathEnrollmentRuleService(ORG_ID, 'actor-1', { pathId: PATH_ID, ruleId });
    await setPublicApiLearningPathTagsService(ORG_ID, 'actor-1', { pathId: PATH_ID }, { tagIds: [] });

    expect(mocks.updatePathCourseService).toHaveBeenCalledWith(PATH_ID, courseId, coursePayload, 'actor-1', adminRoles);
    expect(mocks.addPathEnrollmentRuleService).toHaveBeenCalledWith(
      PATH_ID,
      { kind: 'ALL_LEARNERS' },
      'actor-1',
      adminRoles
    );
    expect(mocks.removePathEnrollmentRuleService).toHaveBeenCalledWith(PATH_ID, ruleId, 'actor-1', adminRoles);
    expect(mocks.setLearningPathTagsService).toHaveBeenCalledWith(PATH_ID, { tagIds: [] }, 'actor-1', adminRoles);

    mocks.resolveLearningPath.mockResolvedValue({ id: PATH_ID, organizationId: 'other-org' });

    await expect(
      updatePublicApiPathCourseService(ORG_ID, 'actor-1', { pathId: PATH_ID, courseId }, coursePayload)
    ).rejects.toMatchObject({ code: ErrorCodes.LEARNING_PATH_NOT_FOUND, statusCode: 404 });
    await expect(
      setPublicApiLearningPathTagsService(ORG_ID, 'actor-1', { pathId: PATH_ID }, { tagIds: [] })
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('resolves a path by its 8-character short id', async () => {
    mocks.listLearningPathCourses.mockResolvedValue([]);
    mocks.updateLearningPathService.mockResolvedValue({ id: PATH_ID });

    await getLearningPathService(ORG_ID, 'actor-1', { pathId: 'AbC123Xy' });
    await updatePublicApiLearningPathService(ORG_ID, 'actor-1', { pathId: 'AbC123Xy' }, { name: 'X' });

    expect(mocks.resolveLearningPath).toHaveBeenCalledWith('AbC123Xy');
    expect(mocks.updateLearningPathService).toHaveBeenCalledWith(
      PATH_ID,
      'actor-1',
      { name: 'X' },
      {
        [ORG_ID]: ROLE.ADMIN
      },
      { eventSource: 'public_api', publishCourses: true }
    );
  });

  it('a removed member can no longer read the path', async () => {
    mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.STUDENT);
    mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', roleId: ROLE.STUDENT, removedAt: '2026-01-01' });

    await expect(getLearningPathService(ORG_ID, 'student-1', { pathId: PATH_ID })).rejects.toMatchObject({
      statusCode: 403
    });
    expect(mocks.getLearningPathDetail).not.toHaveBeenCalled();
  });

  it('rejects paths from other organizations', async () => {
    mocks.resolveLearningPath.mockResolvedValue({ id: PATH_ID, organizationId: 'other-org' });

    await expect(getLearningPathService(ORG_ID, 'actor-1', { pathId: PATH_ID })).rejects.toMatchObject({
      code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
      statusCode: 404
    });
    await expect(deletePublicApiLearningPathService(ORG_ID, 'actor-1', { pathId: PATH_ID })).rejects.toMatchObject({
      code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
      statusCode: 404
    });
  });

  it('requires an automation actor to create paths', async () => {
    await expect(
      createPublicApiLearningPathService(ORG_ID, null, { name: 'P', description: 'D' })
    ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED, statusCode: 401 });

    expect(mocks.createLearningPathService).not.toHaveBeenCalled();
  });

  it('creates paths with cost in a single step', async () => {
    mocks.createLearningPathService.mockResolvedValue({ id: PATH_ID, name: 'P', cost: 5000 });

    const result = await createPublicApiLearningPathService(ORG_ID, 'actor-1', {
      name: 'P',
      description: 'D',
      cost: 5000
    });

    expect(mocks.createLearningPathService).toHaveBeenCalledWith(
      ORG_ID,
      'actor-1',
      { name: 'P', description: 'D', cost: 5000 },
      { [ORG_ID]: ROLE.ADMIN }
    );
    expect(mocks.updateLearningPathService).not.toHaveBeenCalled();
    expect(result).toMatchObject({ cost: 5000 });
  });

  it('adds courses to org paths only', async () => {
    mocks.addCoursesToPathService.mockResolvedValue([{ id: 'pc-1' }]);

    const result = await addCoursesToPublicApiLearningPathService(
      ORG_ID,
      'actor-1',
      { pathId: PATH_ID },
      { courseIds: ['c-1'] }
    );

    expect(mocks.addCoursesToPathService).toHaveBeenCalledWith(PATH_ID, { courseIds: ['c-1'] }, 'actor-1', {
      [ORG_ID]: ROLE.ADMIN
    });
    expect(result).toHaveLength(1);
  });

  it('updates org paths only', async () => {
    mocks.updateLearningPathService.mockResolvedValue({ id: PATH_ID, name: 'Renamed' });

    const result = await updatePublicApiLearningPathService(
      ORG_ID,
      'actor-1',
      { pathId: PATH_ID },
      { name: 'Renamed' },
      { eventSource: 'mcp', publishCourses: false }
    );

    expect(mocks.updateLearningPathService).toHaveBeenCalledWith(
      PATH_ID,
      'actor-1',
      { name: 'Renamed' },
      { [ORG_ID]: ROLE.ADMIN },
      { eventSource: 'mcp', publishCourses: false }
    );
    expect(result).toMatchObject({ name: 'Renamed' });
  });

  it('requires an automation actor to update or reorder paths', async () => {
    await expect(
      updatePublicApiLearningPathService(ORG_ID, null, { pathId: PATH_ID }, { name: 'X' })
    ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED, statusCode: 401 });
    await expect(
      reorderPublicApiPathCoursesService(ORG_ID, null, { pathId: PATH_ID }, { courseIds: [PATH_ID] })
    ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED, statusCode: 401 });

    expect(mocks.updateLearningPathService).not.toHaveBeenCalled();
    expect(mocks.reorderPathCoursesService).not.toHaveBeenCalled();
  });

  it('reorders courses in org paths only', async () => {
    mocks.reorderPathCoursesService.mockResolvedValue({ id: PATH_ID });

    const courseId = '33333333-3333-3333-3333-333333333333';
    const result = await reorderPublicApiPathCoursesService(
      ORG_ID,
      'actor-1',
      { pathId: PATH_ID },
      { courseIds: [courseId] }
    );

    expect(mocks.reorderPathCoursesService).toHaveBeenCalledWith(PATH_ID, [courseId], 'actor-1', {
      [ORG_ID]: ROLE.ADMIN
    });
    expect(result).toMatchObject({ id: PATH_ID });
  });

  it('lists members of org paths with paging', async () => {
    mocks.listLearningPathMembers.mockResolvedValue({
      data: [{ id: 'm-1' }],
      pagination: { page: 2, limit: 10, total: 1, totalPages: 1 }
    });

    const result = await listPublicApiLearningPathMembersService(
      ORG_ID,
      'actor-1',
      { pathId: PATH_ID },
      { page: 2, limit: 10, search: 'ada' }
    );

    expect(mocks.listLearningPathMembers).toHaveBeenCalledWith(PATH_ID, {
      page: 2,
      limit: 10,
      search: 'ada',
      roleId: undefined,
      status: undefined
    });
    expect(result.data).toHaveLength(1);
    expect(result.pagination).toMatchObject({ page: 2 });
  });

  it('removes courses from org paths only', async () => {
    mocks.removeCourseFromPathService.mockResolvedValue({ id: PATH_ID });

    const courseId = '33333333-3333-3333-3333-333333333333';
    const result = await removeCourseFromPublicApiPathService(ORG_ID, 'actor-1', {
      pathId: PATH_ID,
      courseId
    });

    expect(mocks.removeCourseFromPathService).toHaveBeenCalledWith(PATH_ID, courseId, 'actor-1', {
      [ORG_ID]: ROLE.ADMIN
    });
    expect(result).toMatchObject({ id: PATH_ID });
  });

  describe('key creator role matrix', () => {
    it('an assigned path tutor reads and updates but cannot delete', async () => {
      mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.TUTOR);
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-tutor', roleId: ROLE.TUTOR, removedAt: null });
      mocks.isTutorAssigned.mockResolvedValue(true);
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.updateLearningPathService.mockResolvedValue({ id: PATH_ID, name: 'Renamed' });

      const detail = await getLearningPathService(ORG_ID, 'tutor-1', { pathId: PATH_ID });
      expect(detail.id).toBe(PATH_ID);

      await updatePublicApiLearningPathService(ORG_ID, 'tutor-1', { pathId: PATH_ID }, { name: 'Renamed' });
      expect(mocks.updateLearningPathService).toHaveBeenCalled();

      await expect(deletePublicApiLearningPathService(ORG_ID, 'tutor-1', { pathId: PATH_ID })).rejects.toMatchObject({
        statusCode: 403
      });
      expect(mocks.deleteLearningPathService).not.toHaveBeenCalled();
    });

    it('an org admin can delete', async () => {
      mocks.deleteLearningPathService.mockResolvedValue({ id: PATH_ID });

      await expect(deletePublicApiLearningPathService(ORG_ID, 'admin-1', { pathId: PATH_ID })).resolves.toEqual({
        id: PATH_ID
      });
    });

    it('an org tutor not assigned to the path cannot write', async () => {
      mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.TUTOR);
      mocks.getMemberByPathAndProfile.mockResolvedValue(null);
      mocks.isTutorAssigned.mockResolvedValue(false);

      await expect(
        updatePublicApiLearningPathService(ORG_ID, 'tutor-2', { pathId: PATH_ID }, { name: 'X' })
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(mocks.updateLearningPathService).not.toHaveBeenCalled();
    });

    it('an org student who is not on the path cannot read it', async () => {
      mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.STUDENT);
      mocks.getMemberByPathAndProfile.mockResolvedValue(null);

      await expect(getLearningPathService(ORG_ID, 'student-2', { pathId: PATH_ID })).rejects.toMatchObject({
        statusCode: 403
      });
    });

    it('a student reads but cannot write', async () => {
      mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.STUDENT);
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-student', roleId: ROLE.STUDENT });
      mocks.listLearningPathCourses.mockResolvedValue([]);

      const detail = await getLearningPathService(ORG_ID, 'student-1', { pathId: PATH_ID });
      expect(detail).toBeDefined();

      await expect(
        updatePublicApiLearningPathService(ORG_ID, 'student-1', { pathId: PATH_ID }, { name: 'X' })
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(mocks.updateLearningPathService).not.toHaveBeenCalled();
    });

    it('a student member of an unpublished path gets the 404 the path detail raises', async () => {
      const { AppError } = await import('@api/utils/errors');
      mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.STUDENT);
      mocks.resolveLearningPath.mockResolvedValue({ id: PATH_ID, organizationId: ORG_ID, isPublished: false });
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-student', roleId: ROLE.STUDENT, removedAt: null });
      mocks.getLearningPathDetail.mockRejectedValue(
        new AppError('Learning path not found', ErrorCodes.LEARNING_PATH_NOT_FOUND, 404)
      );

      await expect(getLearningPathService(ORG_ID, 'student-1', { pathId: PATH_ID })).rejects.toMatchObject({
        code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
        statusCode: 404
      });
      expect(mocks.getLearningPathDetail).toHaveBeenCalledWith(PATH_ID, 'student-1', { [ORG_ID]: ROLE.STUDENT });
    });

    it('an outsider reads nothing and writes nothing', async () => {
      mocks.getOrganizationMemberRoleId.mockResolvedValue(null);

      await expect(getLearningPathService(ORG_ID, 'outsider-1', { pathId: PATH_ID })).rejects.toMatchObject({
        statusCode: 403
      });
      await expect(
        updatePublicApiLearningPathService(ORG_ID, 'outsider-1', { pathId: PATH_ID }, { name: 'X' })
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(mocks.updateLearningPathService).not.toHaveBeenCalled();
    });

    it('a key whose creator was later demoted loses write access', async () => {
      mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.STUDENT);
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', roleId: ROLE.STUDENT });

      await expect(deletePublicApiLearningPathService(ORG_ID, 'demoted-1', { pathId: PATH_ID })).rejects.toMatchObject({
        statusCode: 403
      });
      expect(mocks.deleteLearningPathService).not.toHaveBeenCalled();
    });

    it('an admin or assigned tutor can list path members but a student or outsider cannot', async () => {
      mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.ADMIN);
      mocks.listLearningPathMembers.mockResolvedValue({
        data: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }
      });

      await listPublicApiLearningPathMembersService(ORG_ID, 'admin-1', { pathId: PATH_ID }, { page: 1, limit: 20 });
      expect(mocks.listLearningPathMembers).toHaveBeenCalled();

      mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.STUDENT);
      await expect(
        listPublicApiLearningPathMembersService(ORG_ID, 'student-1', { pathId: PATH_ID }, { page: 1, limit: 20 })
      ).rejects.toMatchObject({ statusCode: 403 });

      mocks.getOrganizationMemberRoleId.mockResolvedValue(null);
      await expect(
        listPublicApiLearningPathMembersService(ORG_ID, 'outsider-1', { pathId: PATH_ID }, { page: 1, limit: 20 })
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('members', () => {
    const memberParams = { pathId: PATH_ID, memberId: MEMBER_ID };

    it('adds members as the key creator and returns the shared add shape', async () => {
      mocks.addPathMembersService.mockResolvedValue({ mode: 'completed', members: [], requested: 1 });
      const payload = { members: [{ email: 'ada@test.dev', roleId: ROLE.STUDENT as 3 }], sendEmail: true };

      const result = await addPublicApiLearningPathMembersService(ORG_ID, 'actor-1', { pathId: PATH_ID }, payload);

      expect(mocks.addPathMembersService).toHaveBeenCalledWith(PATH_ID, payload, 'actor-1', { [ORG_ID]: ROLE.ADMIN });
      expect(result).toEqual({
        mode: 'completed',
        requested: 1,
        members: [],
        jobId: null,
        enrolled: null,
        invited: null,
        failed: null,
        skippedStaffInviteEmails: null
      });
    });

    it('returns a queued add in the same shape so the route can answer 202', async () => {
      mocks.addPathMembersService.mockResolvedValue({ mode: 'queued', jobId: 'job-1', requested: 60 });

      const result = await addPublicApiLearningPathMembersService(
        ORG_ID,
        'actor-1',
        { pathId: PATH_ID },
        { members: [{ email: 'a@test.dev', roleId: ROLE.STUDENT as 3 }], sendEmail: true }
      );

      expect(result).toEqual({
        mode: 'queued',
        requested: 60,
        members: [],
        jobId: 'job-1',
        enrolled: null,
        invited: null,
        failed: null,
        skippedStaffInviteEmails: null
      });
    });

    it('reads one member by member id through their profile id', async () => {
      mocks.getPathMemberDetailService.mockResolvedValue({ member: STUDENT_MEMBER, courses: [] });

      await getPublicApiLearningPathMemberService(ORG_ID, 'actor-1', memberParams);

      expect(mocks.getMemberById).toHaveBeenCalledWith(MEMBER_ID);
      expect(mocks.getPathMemberDetailService).toHaveBeenCalledWith(PATH_ID, PROFILE_ID, 'actor-1', {
        [ORG_ID]: ROLE.ADMIN
      });
    });

    it.each([
      ['another path', { ...STUDENT_MEMBER, learningPathId: 'other-path' }],
      ['a removed member', { ...STUDENT_MEMBER, removedAt: '2026-01-01T00:00:00.000Z' }],
      ['an unknown member', null]
    ])('404s for %s', async (_label, member) => {
      mocks.getMemberById.mockResolvedValue(member);

      for (const call of [
        () => getPublicApiLearningPathMemberService(ORG_ID, 'actor-1', memberParams),
        () =>
          updatePublicApiLearningPathMemberRoleService(ORG_ID, 'actor-1', memberParams, { roleId: ROLE.TUTOR as 2 }),
        () => removePublicApiLearningPathMemberService(ORG_ID, 'actor-1', memberParams)
      ]) {
        await expect(call()).rejects.toMatchObject({
          code: ErrorCodes.LEARNING_PATH_MEMBER_NOT_FOUND,
          statusCode: 404
        });
      }

      expect(mocks.getPathMemberDetailService).not.toHaveBeenCalled();
      expect(mocks.updatePathMemberRoleService).not.toHaveBeenCalled();
      expect(mocks.removePathMemberService).not.toHaveBeenCalled();
    });

    it('changes the role and removes through the domain services', async () => {
      mocks.updatePathMemberRoleService.mockResolvedValue({ ...STUDENT_MEMBER, roleId: ROLE.TUTOR });
      mocks.removePathMemberService.mockResolvedValue({ ...STUDENT_MEMBER, removedAt: '2026-01-01' });

      await updatePublicApiLearningPathMemberRoleService(ORG_ID, 'actor-1', memberParams, { roleId: ROLE.TUTOR as 2 });
      await removePublicApiLearningPathMemberService(ORG_ID, 'actor-1', memberParams);

      expect(mocks.updatePathMemberRoleService).toHaveBeenCalledWith(PATH_ID, MEMBER_ID, ROLE.TUTOR, 'actor-1', {
        [ORG_ID]: ROLE.ADMIN
      });
      expect(mocks.removePathMemberService).toHaveBeenCalledWith(PATH_ID, MEMBER_ID, 'actor-1', {
        [ORG_ID]: ROLE.ADMIN
      });
    });

    it('reshapes the queued add status to the public envelope', async () => {
      mocks.getBulkPathEnrollmentStatus.mockResolvedValue({
        job: {
          id: 'job-1',
          domain: 'audience',
          status: 'completed',
          stage: null,
          progressPercent: 100,
          createdAt: 'a',
          updatedAt: 'b',
          result: { requested: 2, enrolled: 2, invited: 0, failed: [] },
          error: { code: 'X', message: 'm', details: { secret: true } }
        },
        events: [{ at: 'a', type: 'started' }],
        nextPollMs: 1500
      });

      const result = await getPublicApiLearningPathBulkEnrollmentService(
        ORG_ID,
        'actor-1',
        { pathId: PATH_ID, jobId: 'job-1' },
        { pollCount: 3 }
      );

      expect(mocks.getBulkPathEnrollmentStatus).toHaveBeenCalledWith(
        PATH_ID,
        'job-1',
        'actor-1',
        { [ORG_ID]: ROLE.ADMIN },
        3
      );
      expect(result).toEqual({
        job: {
          id: 'job-1',
          status: 'completed',
          progressPercent: 100,
          createdAt: 'a',
          updatedAt: 'b',
          result: { requested: 2, enrolled: 2, invited: 0, failed: [] },
          error: { code: 'X', message: 'm' }
        },
        nextPollMs: 1500
      });
    });

    it('a bulk job from another path or org is a 404 from the domain check', async () => {
      mocks.getBulkPathEnrollmentStatus.mockRejectedValue(
        Object.assign(new Error('Bulk enrollment not found'), { code: ErrorCodes.NOT_FOUND, statusCode: 404 })
      );

      await expect(
        getPublicApiLearningPathBulkEnrollmentService(
          ORG_ID,
          'actor-1',
          { pathId: PATH_ID, jobId: 'x' },
          { pollCount: 0 }
        )
      ).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe('invite link, analytics, available courses and certificates', () => {
    it('serve the path resolved inside the key organization', async () => {
      mocks.fetchInviteLinkForResource.mockResolvedValue(null);
      mocks.getOrCreateInviteLinkForResource.mockResolvedValue({ id: 'link-1' });
      mocks.toggleInviteLinkForResource.mockResolvedValue({ id: 'link-1', isRevoked: true });
      mocks.getPathAnalyticsService.mockResolvedValue({ summary: {}, funnel: [], stuckItems: [], students: [] });
      mocks.listAddablePathCoursesService.mockResolvedValue({ items: [], pagination: {} });
      mocks.listLearningPathCertificatesService.mockResolvedValue({ items: [], pagination: {} });
      const roles = { [ORG_ID]: ROLE.ADMIN };
      const params = { pathId: 'AbC123Xy' };

      await getPublicApiLearningPathInviteLinkService(ORG_ID, 'actor-1', params);
      await createPublicApiLearningPathInviteLinkService(ORG_ID, 'actor-1', params);
      await setPublicApiLearningPathInviteLinkRevokedService(ORG_ID, 'actor-1', params, { isRevoked: true });
      await getPublicApiLearningPathAnalyticsService(ORG_ID, 'actor-1', params);
      await listPublicApiAvailablePathCoursesService(ORG_ID, 'actor-1', params, { page: 1, limit: 20 });
      await listPublicApiLearningPathCertificatesService(ORG_ID, 'actor-1', params, { page: 1, limit: 20 });

      expect(mocks.fetchInviteLinkForResource).toHaveBeenCalledWith('LEARNING_PATH', PATH_ID);
      expect(mocks.getOrCreateInviteLinkForResource).toHaveBeenCalledWith('LEARNING_PATH', PATH_ID, 'actor-1');
      expect(mocks.toggleInviteLinkForResource).toHaveBeenCalledWith('LEARNING_PATH', PATH_ID, true, 'actor-1');
      expect(mocks.getPathAnalyticsService).toHaveBeenCalledWith(PATH_ID, 'actor-1', roles);
      expect(mocks.listAddablePathCoursesService).toHaveBeenCalledWith(PATH_ID, 'actor-1', roles, {
        page: 1,
        limit: 20
      });
      expect(mocks.listLearningPathCertificatesService).toHaveBeenCalledWith(PATH_ID, 'actor-1', roles, {
        page: 1,
        limit: 20
      });
    });

    it('renders a member certificate in the requested format', async () => {
      mocks.assembleLearningPathMemberCertificateRender.mockResolvedValue({ data: { courseName: 'Path' } });
      mocks.generateCertificatePng.mockResolvedValue(new Uint8Array([1]));
      mocks.generateCertificatePdf.mockResolvedValue(new Uint8Array([2]));

      const png = await downloadPublicApiLearningPathCertificateService(
        ORG_ID,
        'actor-1',
        { pathId: PATH_ID, memberId: MEMBER_ID },
        { format: 'png' }
      );
      const pdf = await downloadPublicApiLearningPathCertificateService(
        ORG_ID,
        'actor-1',
        { pathId: PATH_ID, memberId: MEMBER_ID },
        { format: 'pdf' }
      );

      expect(mocks.assembleLearningPathMemberCertificateRender).toHaveBeenCalledWith(PATH_ID, MEMBER_ID, 'actor-1', {
        [ORG_ID]: ROLE.ADMIN
      });
      expect(png).toMatchObject({ format: 'png', pathName: 'Path' });
      expect(pdf).toMatchObject({ format: 'pdf' });
    });

    it('a path from another organization is a 404 everywhere', async () => {
      mocks.resolveLearningPath.mockResolvedValue({ id: PATH_ID, organizationId: 'other-org' });
      const params = { pathId: PATH_ID };

      for (const call of [
        () => getPublicApiLearningPathInviteLinkService(ORG_ID, 'actor-1', params),
        () => getPublicApiLearningPathAnalyticsService(ORG_ID, 'actor-1', params),
        () =>
          addPublicApiLearningPathMembersService(ORG_ID, 'actor-1', params, {
            members: [{ email: 'a@test.dev', roleId: ROLE.STUDENT as 3 }],
            sendEmail: true
          }),
        () => listPublicApiLearningPathCertificatesService(ORG_ID, 'actor-1', params, { page: 1, limit: 20 })
      ]) {
        await expect(call()).rejects.toMatchObject({ code: ErrorCodes.LEARNING_PATH_NOT_FOUND, statusCode: 404 });
      }

      expect(mocks.addPathMembersService).not.toHaveBeenCalled();
      expect(mocks.fetchInviteLinkForResource).not.toHaveBeenCalled();
    });
  });

  describe('member management role matrix', () => {
    const payload = { members: [{ email: 'ada@test.dev', roleId: ROLE.STUDENT as 3 }], sendEmail: true };

    it('an assigned path tutor can add students', async () => {
      mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.TUTOR);
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-tutor', roleId: ROLE.TUTOR, removedAt: null });
      mocks.addPathMembersService.mockResolvedValue({ mode: 'completed', members: [], requested: 1 });

      await addPublicApiLearningPathMembersService(ORG_ID, 'tutor-1', { pathId: PATH_ID }, payload);

      expect(mocks.addPathMembersService).toHaveBeenCalledWith(PATH_ID, payload, 'tutor-1', { [ORG_ID]: ROLE.TUTOR });
    });

    it.each([
      ['a student', ROLE.STUDENT],
      ['an org tutor not on the path', ROLE.TUTOR],
      ['a demoted key creator', ROLE.STUDENT]
    ])('%s cannot manage members, invite links, analytics or certificates', async (_label, roleId) => {
      mocks.getOrganizationMemberRoleId.mockResolvedValue(roleId);
      mocks.getMemberByPathAndProfile.mockResolvedValue(null);
      const params = { pathId: PATH_ID };

      for (const call of [
        () => addPublicApiLearningPathMembersService(ORG_ID, 'actor-2', params, payload),
        () => removePublicApiLearningPathMemberService(ORG_ID, 'actor-2', { pathId: PATH_ID, memberId: MEMBER_ID }),
        () => createPublicApiLearningPathInviteLinkService(ORG_ID, 'actor-2', params),
        () => getPublicApiLearningPathAnalyticsService(ORG_ID, 'actor-2', params),
        () => listPublicApiLearningPathCertificatesService(ORG_ID, 'actor-2', params, { page: 1, limit: 20 })
      ]) {
        await expect(call()).rejects.toMatchObject({ statusCode: 403 });
      }

      expect(mocks.addPathMembersService).not.toHaveBeenCalled();
      expect(mocks.removePathMemberService).not.toHaveBeenCalled();
      expect(mocks.getOrCreateInviteLinkForResource).not.toHaveBeenCalled();
      expect(mocks.getPathAnalyticsService).not.toHaveBeenCalled();
    });

    it('a non-member key creator is refused before any lookup', async () => {
      mocks.getOrganizationMemberRoleId.mockResolvedValue(null);

      await expect(
        addPublicApiLearningPathMembersService(ORG_ID, 'outsider', { pathId: PATH_ID }, payload)
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(mocks.resolveLearningPath).not.toHaveBeenCalled();
    });

    it('a keyless call is a 401', async () => {
      await expect(
        addPublicApiLearningPathMembersService(ORG_ID, null, { pathId: PATH_ID }, payload)
      ).rejects.toMatchObject({ statusCode: 401 });
    });
  });
});
