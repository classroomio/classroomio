/**
 * The two scopes of a path's courses. Learners see the published courses
 * ("visible"); grants, compliance and team views cover every linked course,
 * published or not. A removed link or an inactive course is in neither.
 *
 * Skipped when no database URL is available.
 */
import { describe, expect, it } from 'vitest';

import { sql } from 'drizzle-orm';

import {
  getCourseIdsInPath,
  getLinkedCourseIdsInPath,
  listCourseIdsWithLiveNonPathGrant,
  listLearningPathCourses,
  listLearningPaths,
  listPathIdsContainingCourse,
  listPublicLearningPaths
} from '@cio/db/queries/learning-path';
import type { DbOrTxClient } from '@cio/db/drizzle';

import {
  addPathCourses,
  hasDatabase,
  insertCourse,
  insertGrant,
  insertMember,
  insertOrganization,
  insertPath,
  insertProfile,
  withRollback
} from './fixtures/learner-db';

const describeDb = hasDatabase ? describe : describe.skip;
const AT = '2026-01-01T00:00:00.000Z';

/** A path holding, in order: Published, Draft (unpublished), Removed (link removed), Archived (inactive course), Last. */
async function seedPath(tx: DbOrTxClient) {
  const orgId = await insertOrganization(tx, 'scope-org');
  const published = await insertCourse(tx, orgId, 'Published', { lessons: 1 });
  const draft = await insertCourse(tx, orgId, 'Draft', { lessons: 1, isPublished: false });
  const removed = await insertCourse(tx, orgId, 'Removed', { lessons: 1 });
  const archived = await insertCourse(tx, orgId, 'Archived', { lessons: 1, status: 'DRAFT' });
  const last = await insertCourse(tx, orgId, 'Last', { lessons: 1 });

  const path = await insertPath(tx, orgId, 'Scoped path', { isPublished: true });
  await addPathCourses(tx, path.pathId, [published.courseId, draft.courseId]);
  await addPathCourses(tx, path.pathId, [removed.courseId], AT);
  await tx.execute(sql`
    INSERT INTO learning_path_course (learning_path_id, course_id, "order")
    VALUES (${path.pathId}, ${archived.courseId}, 3), (${path.pathId}, ${last.courseId}, 4)`);

  return { orgId, pathId: path.pathId, courses: { published, draft, removed, archived, last } };
}

describeDb('path course scopes', () => {
  it('lists published courses to learners and every linked course to grants and the team', async () => {
    await withRollback(async (tx) => {
      const { pathId, courses } = await seedPath(tx);

      expect(await getCourseIdsInPath(pathId, tx)).toEqual([courses.published.courseId, courses.last.courseId]);
      expect(await getLinkedCourseIdsInPath(pathId, tx)).toEqual([
        courses.published.courseId,
        courses.draft.courseId,
        courses.last.courseId
      ]);
    });
  });

  it('numbers the listed courses within their scope', async () => {
    await withRollback(async (tx) => {
      const { pathId } = await seedPath(tx);

      const visible = await listLearningPathCourses(pathId, tx);
      const linked = await listLearningPathCourses(pathId, tx, { includeHidden: true });

      expect(visible.map((course) => [course.order, course.title])).toEqual([
        [1, 'Published'],
        [2, 'Last']
      ]);
      expect(linked.map((course) => [course.order, course.title, course.isPublished])).toEqual([
        [1, 'Published', true],
        [2, 'Draft', false],
        [3, 'Last', true]
      ]);
    });
  });

  it('counts linked courses for the team list and visible courses for the public list', async () => {
    await withRollback(async (tx) => {
      const { orgId } = await seedPath(tx);

      const teamList = await listLearningPaths(orgId, {}, tx);
      const publicList = await listPublicLearningPaths(orgId, {}, tx);

      expect(teamList.data.map((path) => path.courseCount)).toEqual([3]);
      expect(publicList.data.map((path) => path.courseCount)).toEqual([2]);
    });
  });

  it('finds the active paths that hold a course, published or not', async () => {
    await withRollback(async (tx) => {
      const { orgId, pathId, courses } = await seedPath(tx);
      const deletedPath = await insertPath(tx, orgId, 'Deleted path', { status: 'DELETED' });
      await addPathCourses(tx, deletedPath.pathId, [courses.draft.courseId]);

      expect(await listPathIdsContainingCourse(courses.draft.courseId, tx)).toEqual([pathId]);
      expect(await listPathIdsContainingCourse(courses.removed.courseId, tx)).toEqual([]);
      expect(await listPathIdsContainingCourse(courses.archived.courseId, tx)).toEqual([]);
    });
  });

  it('reads live non-path grants for many courses at once', async () => {
    await withRollback(async (tx) => {
      const { pathId, courses } = await seedPath(tx);
      const learnerId = await insertProfile(tx, 'scope-learner');
      const grant = async (course: { courseId: string; groupId: string }, source: string, revokedAt?: string) => {
        const groupMemberId = await insertMember(tx, course.groupId, learnerId);
        await insertGrant(
          tx,
          { groupMemberId, courseId: course.courseId, profileId: learnerId, source, grantedAt: AT },
          { learningPathId: source === 'LEARNING_PATH' ? pathId : undefined, revokedAt }
        );
      };
      await grant(courses.published, 'INVITE');
      await grant(courses.draft, 'LEARNING_PATH');
      await grant(courses.last, 'INVITE', AT);

      const granted = await listCourseIdsWithLiveNonPathGrant(
        [courses.published.courseId, courses.draft.courseId, courses.last.courseId],
        learnerId,
        tx
      );

      expect([...granted]).toEqual([courses.published.courseId]);
      expect(await listCourseIdsWithLiveNonPathGrant([], learnerId, tx)).toEqual(new Set());
    });
  });
});
