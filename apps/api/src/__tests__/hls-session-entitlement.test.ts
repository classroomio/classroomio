import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ listCourses: vi.fn(), getCourse: vi.fn(), canReach: vi.fn() }));

vi.mock('@cio/utils/constants', () => ({ ContentType: {}, ROLE: { ADMIN: 1, TUTOR: 2, STUDENT: 3 } }));
vi.mock('@cio/core/services/course/progression', () => ({ assertStudentCanAccessContent: vi.fn() }));
vi.mock('@cio/core/services/course/course', () => ({ ensureProgramCourseAccess: vi.fn() }));
vi.mock('@cio/db/queries/course/course', () => ({
  getCourseById: mocks.getCourse,
  getCourseProgress: vi.fn()
}));
vi.mock('@cio/db/queries/assets', () => ({ listCourseIdsUsingAssetInLessons: mocks.listCourses }));
vi.mock('@cio/db/queries/group', () => ({
  getCourseMemberAccess: mocks.canReach,
  getCourseProgramAccess: vi.fn().mockResolvedValue(null)
}));
vi.mock('@api/utils/redis/course-content-cache', () => ({ getCachedCourseContentItemsForStudentAccessCheck: vi.fn() }));
vi.mock('@api/services/learning-path', () => ({ assertCourseNotLockedForStudent: vi.fn() }));

import * as access from '@api/services/course/access';

const ASSET = { id: 'asset-1', organizationId: 'org-1' };

describe('canSessionStreamAsset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listCourses.mockResolvedValue([]);
  });

  it('rejects a caller who is not in the asset organization', async () => {
    await expect(access.canSessionStreamAsset(ASSET, 'user-1', { 'org-2': 1 })).resolves.toBe(false);
  });

  it('rejects an anonymous caller', async () => {
    await expect(access.canSessionStreamAsset(ASSET, undefined, { 'org-1': 1 })).resolves.toBe(false);
  });

  it('lets an org admin stream any asset', async () => {
    await expect(access.canSessionStreamAsset(ASSET, 'user-1', { 'org-1': 1 })).resolves.toBe(true);
  });

  it('rejects a student when the asset sits in no course', async () => {
    await expect(access.canSessionStreamAsset(ASSET, 'user-1', { 'org-1': 3 })).resolves.toBe(false);
  });
});
