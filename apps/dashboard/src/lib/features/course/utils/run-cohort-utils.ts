/** A starting name for a new cohort on a course: the course title and the current month. */
export function defaultCohortName(courseTitle: string, now = new Date()): string {
  const month = now.toLocaleString(undefined, { month: 'short', year: 'numeric' });

  return courseTitle ? `${courseTitle} · ${month}` : month;
}

/** A `datetime-local` input value as an ISO instant, or null when empty or invalid. */
export function toIsoOrNull(value: string): string | null {
  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
