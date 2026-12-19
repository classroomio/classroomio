import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { copyCourseModal, copyCourseModalInitialState } from '../utils/store';

import type { CloneCourseRequest } from '../utils/types';
import type { TCourseClone } from '@cio/utils/validation/course';
import { ZCourseClone } from '@cio/utils/validation/course';
import { adjustOrgLimitUsage, currentOrg } from '$lib/utils/store/org';
import { showLimitReachedPromptForError } from '$features/ui/utils/limit-reached-utils';
import { orgNavCountsApi } from '$features/ui/sidebar/org-sidebar/org-nav-counts.svelte';
import { generateSlug } from '@cio/utils/functions';
import { get } from 'svelte/store';
import { goto } from '$app/navigation';
import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { resolve } from '$app/paths';
import { snackbar } from '$features/ui/snackbar/store';
import { t } from '$lib/utils/functions/translations';

/**
 * API class for course operations
 */
export class CourseCloneApi extends BaseApiWithErrors {
  /**
   * Clones a course
   * @param courseId The ID of the course to clone
   * @param title Course title
   * @param description Course description (optional)
   * @returns The cloned course data or null on error
   */
  async clone(courseId: string, title: string, description?: string) {
    // Generate unique slug from the title
    const slug = generateSlug(title, { appendTimestamp: true });

    // Prepare data for validation
    const data: TCourseClone = {
      title,
      description,
      slug,
      organizationId: get(currentOrg).id
    };

    // Client-side validation
    const result = ZCourseClone.safeParse(data);
    if (!result.success) {
      this.errors = mapZodErrorsToTranslations(result.error, 'course');
      return null;
    }

    await this.execute<CloneCourseRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].clone.$post({
          param: { courseId },
          json: result.data
        }),
      logContext: 'cloning course',
      onSuccess: (response) => {
        this.errors = {};

        copyCourseModal.set({ ...copyCourseModalInitialState, open: false });

        orgNavCountsApi.adjustCount('courses', 1);
        adjustOrgLimitUsage('courses', 1);

        // Navigate to the new course
        goto(resolve(`/courses/${response.course.id}`, {}));

        snackbar.success(t.get('courses.copy_course.success.course_cloned'));
      },
      onError: (result) => {
        if (showLimitReachedPromptForError(result)) return;

        if (result.field) {
          this.errors[result.field] = result.message;
        } else {
          snackbar.error(result.message);
        }
      }
    });
  }
}

export const courseCloneApi = /* @__PURE__ */ new CourseCloneApi();
