import { AppError, ErrorCodes } from '@api/utils/errors';
import { getCourse } from '@cio/core/services/course/course';
import { toCourseLandingPage } from '@api/utils/course-landing-page';
import { resolvePublicHeroVideo } from '@api/services/assets/hero-video';
import { getCourseHeroVideo } from '@cio/utils/validation/media';

/**
 * Loads a published course by slug for its public landing page, with its hero video ready to play.
 * Throws a 404 `AppError` when the course is missing, unpublished or private.
 */
export async function getCourseLandingPage(slug: string) {
  const course = await getCourse(undefined, slug);

  if (!course.isPublished || course.isPrivate) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const orgId = 'org' in course ? course.org.id : null;
  const storedHeroVideo = getCourseHeroVideo(course.metadata);
  const heroVideo = orgId ? await resolvePublicHeroVideo(storedHeroVideo, orgId) : null;
  const landingPage = toCourseLandingPage(course);

  return { ...landingPage, heroVideo };
}
