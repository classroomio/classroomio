/**
 * Path of the Originality report of a submission. `exerciseId` enables moving between the exercise's
 * submissions; `returnTo` is where the back link goes.
 */
export function getOriginalityReportPath(
  courseId: string,
  submissionId: string,
  options: { exerciseId?: string | null; returnTo?: string | null } = {}
): string {
  const searchParams = new URLSearchParams();
  if (options.exerciseId) searchParams.set('exercise', options.exerciseId);
  if (options.returnTo) searchParams.set('returnTo', options.returnTo);

  const query = searchParams.toString();
  const path = `/courses/${courseId}/submissions/${submissionId}/originality`;

  return query ? `${path}?${query}` : path;
}

/**
 * The in-app path to go back to from a report, or the course submissions board when `returnTo` is not a
 * path inside this course.
 */
export function resolveReportReturnPath(courseId: string, returnTo: string | null): string {
  const fallback = `/courses/${courseId}/submissions`;
  if (!returnTo || !returnTo.startsWith(`/courses/${courseId}/`)) return fallback;

  return returnTo;
}
