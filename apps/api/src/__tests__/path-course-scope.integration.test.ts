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
  getPathsContainingCourseForMember,
  isCourseGrantedOnlyByUnpublishedPaths,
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
  joinPath,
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

/** One course held by an unpublished path and a published path, and a learner in its group with no grant yet. */
async function seedSharedCourse(tx: DbOrTxClient) {
  const orgId = await insertOrganization(tx, 'unpublished-path-org');
  const course = await insertCourse(tx, orgId, 'Shared', { lessons: 1 });
  const learnerId = await insertProfile(tx, 'unpublished-path-learner');
  const groupMemberId = await insertMember(tx, course.groupId, learnerId);
  const draftPath = await insertPath(tx, orgId, 'Draft path', { isPublished: false });
  const livePath = await insertPath(tx, orgId, 'Live path');
  await addPathCourses(tx, draftPath.pathId, [course.courseId]);
  await addPathCourses(tx, livePath.pathId, [course.courseId]);

  const grant = (source: string, options: { learningPathId?: string; revokedAt?: string } = {}) =>
    insertGrant(tx, { groupMemberId, courseId: course.courseId, profileId: learnerId, source, grantedAt: AT }, options);
  const isHidden = () => isCourseGrantedOnlyByUnpublishedPaths(course.courseId, learnerId, tx);

  return {
    courseId: course.courseId,
    learnerId,
    draftPathId: draftPath.pathId,
    livePathId: livePath.pathId,
    grant,
    isHidden
  };
}

describeDb('courses granted through unpublished learning paths', () => {
  it('hides a course the learner holds only through an unpublished path', async () => {
    await withRollback(async (tx) => {
      const { draftPathId, grant, isHidden } = await seedSharedCourse(tx);
      await grant('LEARNING_PATH', { learningPathId: draftPathId });

      expect(await isHidden()).toBe(true);
    });
  });

  it('opens the course when the learner also holds it directly', async () => {
    await withRollback(async (tx) => {
      const { draftPathId, grant, isHidden } = await seedSharedCourse(tx);
      await grant('LEARNING_PATH', { learningPathId: draftPathId });
      await grant('INVITE');

      expect(await isHidden()).toBe(false);
    });
  });

  it('opens the course when a published path grants it too', async () => {
    await withRollback(async (tx) => {
      const { draftPathId, livePathId, grant, isHidden } = await seedSharedCourse(tx);
      await grant('LEARNING_PATH', { learningPathId: draftPathId });
      await grant('LEARNING_PATH', { learningPathId: livePathId });

      expect(await isHidden()).toBe(false);
    });
  });

  it('is false for a learner with no live grant at all', async () => {
    await withRollback(async (tx) => {
      const { draftPathId, grant, isHidden } = await seedSharedCourse(tx);

      expect(await isHidden()).toBe(false);

      await grant('LEARNING_PATH', { learningPathId: draftPathId, revokedAt: AT });

      expect(await isHidden()).toBe(false);
    });
  });

  it('reads only live grants: a revoked direct grant leaves the path grants to decide', async () => {
    await withRollback(async (tx) => {
      const { draftPathId, livePathId, grant, isHidden } = await seedSharedCourse(tx);
      await grant('INVITE', { revokedAt: AT });
      await grant('LEARNING_PATH', { learningPathId: draftPathId });

      expect(await isHidden()).toBe(true);

      await grant('LEARNING_PATH', { learningPathId: livePathId });

      expect(await isHidden()).toBe(false);
    });
  });

  it('opens the course once its path is published', async () => {
    await withRollback(async (tx) => {
      const { draftPathId, grant, isHidden } = await seedSharedCourse(tx);
      await grant('LEARNING_PATH', { learningPathId: draftPathId });

      await tx.execute(sql`UPDATE learning_path SET is_published = true WHERE id = ${draftPathId}`);

      expect(await isHidden()).toBe(false);
    });
  });

  it('leaves an unpublished path out of the paths that hold the course for a member', async () => {
    await withRollback(async (tx) => {
      const { courseId, learnerId, draftPathId, livePathId } = await seedSharedCourse(tx);
      await joinPath(tx, draftPathId, learnerId, AT);
      await joinPath(tx, livePathId, learnerId, AT);

      const paths = await getPathsContainingCourseForMember(courseId, learnerId, tx);
      expect(paths.map((path) => path.id)).toEqual([livePathId]);

      await tx.execute(sql`UPDATE learning_path SET is_published = false WHERE id = ${livePathId}`);

      expect(await getPathsContainingCourseForMember(courseId, learnerId, tx)).toEqual([]);
    });
  });
});
