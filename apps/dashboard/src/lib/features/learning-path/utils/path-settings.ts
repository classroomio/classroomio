export interface SelfEnrollmentStateInput {
  isPrivate: boolean;
  hasPrivateCourse: boolean;
  selfEnrollment: boolean;
}

export interface SelfEnrollmentState {
  disabled: boolean;
  blockedReasonKey: string | null;
}

export function hasPrivateCourseInPath(
  courses: ReadonlyArray<{ isPrivate?: boolean | null }> | null | undefined
): boolean {
  return Boolean(courses?.some((course) => Boolean(course.isPrivate)));
}

export function getSelfEnrollmentState({
  isPrivate,
  hasPrivateCourse,
  selfEnrollment
}: SelfEnrollmentStateInput): SelfEnrollmentState {
  const blockedReasonKey = isPrivate
    ? 'learningPath.settings.self_enrollment.private_blocked'
    : hasPrivateCourse
      ? 'learningPath.settings.self_enrollment.private_course_blocked'
      : null;

  return {
    disabled: isPrivate || (hasPrivateCourse && !selfEnrollment),
    blockedReasonKey
  };
}

export function resolvePathSettingsErrorMessage(
  errors: Record<string, string>,
  fallbackError: string | null
): string | undefined {
  return (
    errors.slug ??
    errors.selfEnrollment ??
    errors.general ??
    Object.values(errors).find(Boolean) ??
    (fallbackError || undefined)
  );
}
