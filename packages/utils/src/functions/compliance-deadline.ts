/**
 * A published COMPLIANCE course must have a completion deadline.
 * Draft courses, non-compliance types, and downloadable certificates do not require one.
 */
export function isPublishedComplianceMissingDeadline(params: {
  type: string | null | undefined;
  isPublished: boolean | null | undefined;
  deadline: string | null | undefined;
}): boolean {
  if (params.isPublished !== true) {
    return false;
  }

  if (params.type !== 'COMPLIANCE') {
    return false;
  }

  return !params.deadline?.trim();
}

/**
 * Course updates replace the certificate JSON value when `certificate` is sent.
 * If the patch omits `deadline`, the stored deadline is cleared.
 */
export function resolveCourseCertificateDeadline(
  currentDeadline: string | null | undefined,
  certificatePatch: { deadline?: string | null } | null | undefined
): string | null | undefined {
  if (certificatePatch === undefined) {
    return currentDeadline;
  }

  if (certificatePatch === null) {
    return null;
  }

  return certificatePatch.deadline ?? null;
}

/**
 * Whether `now` is on or before a course certificate deadline. No deadline, or one that does not parse
 * as a date, never blocks: the course certificate download guard reads it the same way.
 */
export function isWithinCertificateDeadline(deadline: string | null | undefined, now: Date = new Date()): boolean {
  if (!deadline) return true;

  const deadlineDate = new Date(deadline);

  if (Number.isNaN(deadlineDate.getTime())) return true;

  return now.getTime() <= deadlineDate.getTime();
}
