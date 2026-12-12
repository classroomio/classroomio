import { AppError } from '@api/utils/errors';
import { captureCoursePublished, updateCourse } from '@cio/core/services/course/course';
import { ensureCourseSlug } from '@cio/core/services/course/landing-page';
import type { TEventSource } from '@cio/core/services/posthog';
import { emitCoursePublishWebhookEvent } from '@cio/core/services/webhook/emit';
import { scheduleCoursePathsProgressSync } from '@cio/core/services/learning-path/progress-sync-jobs';
import { db } from '@cio/db/drizzle';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import { listLearningPathCourses, type TLearningPathCourseDetail } from '@cio/db/queries/learning-path';

async function publishPathCourse(
  pathCourse: TLearningPathCourseDetail,
  actorId: string,
  eventSource: TEventSource
): Promise<boolean> {
  try {
    const canPublish = await isCourseTeamMemberOrOrgAdmin(pathCourse.courseId, actorId);
    if (!canPublish) return false;

    const slug = await ensureCourseSlug(pathCourse.courseId, pathCourse.title);
    const { course, publishedNow, publishChange } = await updateCourse(
      pathCourse.courseId,
      { slug, isPublished: true },
      db,
      { deferPathSync: true }
    );

    if (publishedNow) {
      captureCoursePublished(course, actorId, eventSource);
    }

    await emitCoursePublishWebhookEvent(pathCourse.courseId, publishChange, actorId);

    return true;
  } catch (error) {
    const isPublishRefusal = error instanceof AppError && error.statusCode < 500;
    if (!isPublishRefusal) {
      console.error('publishPathCourse error:', { courseId: pathCourse.courseId, error });
    }

    return false;
  }
}

export interface TPathCoursePublishOptions {
  eventSource: TEventSource;
  publishCourses: boolean;
}

/**
 * Publishes the path's unpublished courses that the actor teaches or administers.
 * A course that cannot go live (a template, a compliance course without a deadline,
 * a paid course without a payment link) stays unpublished. Schedules the path-wide progress sync of
 * the paths holding them once, after every publish has committed. A learner's own sync between two
 * publishes sees only the courses live at that moment, as with any publish. Never throws; returns
 * the published course ids.
 */
export async function publishPathCourses(
  pathId: string,
  actorId: string,
  eventSource: TEventSource
): Promise<string[]> {
  const pathCourses = await listLearningPathCourses(pathId, undefined, { includeHidden: true }).catch(
    (error: unknown) => {
      console.error('publishPathCourses error:', error);
      return [];
    }
  );
  const unpublishedCourses = pathCourses.filter((pathCourse) => !pathCourse.isPublished);
  const publishedCourseIds: string[] = [];

  for (const pathCourse of unpublishedCourses) {
    const published = await publishPathCourse(pathCourse, actorId, eventSource);
    if (published) {
      publishedCourseIds.push(pathCourse.courseId);
    }
  }

  for (const courseId of publishedCourseIds) {
    scheduleCoursePathsProgressSync(courseId);
  }

  return publishedCourseIds;
}
