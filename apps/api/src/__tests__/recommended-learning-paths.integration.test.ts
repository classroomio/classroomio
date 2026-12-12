/**
 * Runs the Explore path list against a real database: published paths the
 * learner has not joined. Every test builds its own fixture inside a
 * transaction and rolls it back. Skipped when no database URL is available.
 */
import { describe, expect, it } from 'vitest';

import { countPublicLearningPaths, listPublicLearningPaths } from '@cio/db/queries/learning-path';

import {
  addPathCourses,
  hasDatabase,
  insertCourse,
  insertOrganization,
  insertPath,
  insertProfile,
  joinPath,
  withRollback
} from './fixtures/learner-db';

const TUTOR = 2;

describe.skipIf(!hasDatabase)('recommended learning paths (database)', () => {
  it('leaves out every path the learner joined, finished or not, and keeps the ones they left', async () => {
    await withRollback(async (tx) => {
      const ada = await insertProfile(tx, 'ada');
      const bob = await insertProfile(tx, 'bob');
      const orgId = await insertOrganization(tx, 'Org');
      const otherOrgId = await insertOrganization(tx, 'Other');

      const joined = await insertPath(tx, orgId, 'Joined', { isPublished: true });
      const finished = await insertPath(tx, orgId, 'Finished', { isPublished: true });
      const left = await insertPath(tx, orgId, 'Left', { isPublished: true });
      const tutored = await insertPath(tx, orgId, 'Tutored', { isPublished: true });
      const bobsPath = await insertPath(tx, orgId, 'Bob only', { isPublished: true });
      await insertPath(tx, orgId, 'Open', { isPublished: true });
      await insertPath(tx, orgId, 'Private', { isPublished: true, isPrivate: true });
      await insertPath(tx, orgId, 'Draft', { isPublished: false });
      await insertPath(tx, orgId, 'Deleted', { isPublished: true, status: 'DELETED' });
      await insertPath(tx, otherOrgId, 'Foreign', { isPublished: true });

      await joinPath(tx, joined.pathId, ada, '2026-09-01T00:00:00Z', { status: 'IN_PROGRESS' });
      await joinPath(tx, finished.pathId, ada, '2026-08-01T00:00:00Z', {
        status: 'COMPLETED',
        completedAt: '2026-09-01T00:00:00Z'
      });
      await joinPath(tx, left.pathId, ada, '2026-07-01T00:00:00Z', { removedAt: '2026-07-15T00:00:00Z' });
      await joinPath(tx, tutored.pathId, ada, '2026-07-01T00:00:00Z', { roleId: TUTOR });
      await joinPath(tx, bobsPath.pathId, bob, '2026-07-01T00:00:00Z');

      const recommended = await listPublicLearningPaths(orgId, { limit: 20, excludeMemberProfileId: ada }, tx);
      const catalog = await listPublicLearningPaths(orgId, { limit: 20 }, tx);

      expect(recommended.data.map((path) => path.name).sort()).toEqual(['Bob only', 'Left', 'Open']);
      expect(recommended.pagination.total).toBe(3);
      expect(catalog.data.map((path) => path.name).sort()).toEqual([
        'Bob only',
        'Finished',
        'Joined',
        'Left',
        'Open',
        'Tutored'
      ]);
      expect(await countPublicLearningPaths(orgId, tx)).toBe(6);
    });
  }, 30000);

  it('leaves private courses out of the preview and the course count', async () => {
    await withRollback(async (tx) => {
      const orgId = await insertOrganization(tx, 'Org');
      const path = await insertPath(tx, orgId, 'Mixed', { isPublished: true });
      const open = await insertCourse(tx, orgId, 'Open course', { lessons: 1 });
      const hidden = await insertCourse(tx, orgId, 'Private course', { lessons: 1, isPrivate: true });
      await addPathCourses(tx, path.pathId, [hidden.courseId, open.courseId]);

      const { data } = await listPublicLearningPaths(orgId, { limit: 20 }, tx);
      const [listed] = data;

      expect(listed.courseCount).toBe(1);
      expect(listed.previewCourses.map((course) => course.title)).toEqual(['Open course']);
    });
  }, 30000);
});
