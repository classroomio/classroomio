import type { TPublicSiteCourseEnrollment } from '@cio/utils/validation/site';

const ENROLLMENT_PATH = '/proxy/org-site/site/course-enrollment';

/**
 * Whether the signed-in viewer already belongs to the course, read in the browser after hydration so the server HTML
 * stays the same for every visitor. A failed request leaves the viewer as not enrolled.
 */
export class SiteCourseEnrollmentState {
  isEnrolled = $state(false);

  async load(organizationId: string, courseSlug: string) {
    try {
      const query = new URLSearchParams({ organizationId, slug: courseSlug });
      const response = await fetch(`${ENROLLMENT_PATH}?${query}`, {
        credentials: 'include',
        headers: { accept: 'application/json' }
      });
      const body = response.ok
        ? ((await response.json()) as { success?: boolean; data?: TPublicSiteCourseEnrollment })
        : null;

      this.isEnrolled = Boolean(body?.success && body.data?.isEnrolled);
    } catch {
      this.isEnrolled = false;
    }
  }
}
