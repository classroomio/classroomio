import { isResourceLimitReached, type ResourceUsage } from '@cio/utils/plans';

/** True when the plan's course allowance is used up, so every create-course entry point must prompt instead. */
export function isCourseCreationBlocked(courseUsage: ResourceUsage | undefined): boolean {
  return isResourceLimitReached(courseUsage);
}
