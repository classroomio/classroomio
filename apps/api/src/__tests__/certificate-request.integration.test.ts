/**
 * A student requests a course certificate once: the second insert records nothing, and the course team list shows
 * the one request with the student's name. Skipped without a database.
 */
import { describe, expect, it } from 'vitest';

import {
  createCourseCertificateRequest,
  getCourseCertificateRequest,
  listCourseCertificateRequests
} from '@cio/db/queries/certificate';

import { hasDatabase, insertCourse, insertOrganization, insertProfile, withRollback } from './fixtures/learner-db';

describe.skipIf(!hasDatabase)('course certificate requests (database)', () => {
  it('keeps one request per student and course', async () => {
    await withRollback(async (tx) => {
      const orgId = await insertOrganization(tx, 'Org');
      const profileId = await insertProfile(tx, 'requester');
      const course = await insertCourse(tx, orgId, 'Course', { lessons: 1 });

      const first = await createCourseCertificateRequest(
        { courseId: course.courseId, profileId, reason: 'DISABLED' },
        tx
      );
      const second = await createCourseCertificateRequest({ courseId: course.courseId, profileId, reason: 'PLAN' }, tx);
      const stored = await getCourseCertificateRequest(course.courseId, profileId, tx);
      const listed = await listCourseCertificateRequests(course.courseId, { page: 1, limit: 20 }, tx);

      expect(first?.reason).toBe('DISABLED');
      expect(second).toBeNull();
      expect(stored?.id).toBe(first?.id);
      expect(listed.total).toBe(1);
      expect(listed.items).toEqual([expect.objectContaining({ profileId, fullname: 'requester', reason: 'DISABLED' })]);
    });
  }, 30000);
});
