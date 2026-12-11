import { BaseApiWithErrors, classroomio, hasErrorCode, matchesError } from '$lib/utils/services/api';

import type {
  Course,
  CourseFetchError,
  CourseLoadFailure,
  CourseRedirectTarget,
  CreateCourseRequest,
  CreatePaymentRequestRequest,
  DeleteCourseRequest,
  EnrollCourseRequest,
  GetCertificationEvaluationRequest,
  GetCourseProgressRequest,
  GetCourseRedirectRequest,
  GetCourseOptions,
  GetCourseRequest,
  UpdateCourseData,
  UpdateCourseRequest
} from '../utils/types';
import type { TCourseType } from '@cio/db/types';
import type { TCourseFormat } from '@cio/utils/constants/course-format';
import { ZCourseCreate, ZCourseUpdate, type TCourseUpdate } from '@cio/utils/validation/course/course';
import { DEFAULT_COMPLIANCE_SETTINGS } from '../utils/compliance-utils';
import { syncProgressionAccessToCourse } from '../utils/progression-utils';
import { currentOrg } from '$lib/utils/store/org';
import { get } from 'svelte/store';
import { goto } from '$app/navigation';
import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { profile } from '$lib/utils/store/user';
import { resolve } from '$app/paths';
import { snackbar } from '$features/ui/snackbar/store';
import { t } from '$lib/utils/functions/translations';
import { coursesApi } from './courses.svelte';
import { publicConversionFlow } from '../store/public-conversion.svelte';
import { orgNavCountsApi } from '$features/ui/sidebar/org-sidebar/org-nav-counts.svelte';
import { ROLE, ErrorCodes } from '@cio/utils/constants';
import { ContentType } from '@cio/utils/constants/content';
import type { CourseMembers } from '../utils/types';
import type { NonAutoGradableQuestionOffender } from '@cio/utils/validation/course';

type GroupStore = {
  id?: string;
  tutors: CourseMembers;
  students: CourseMembers;
  people: CourseMembers;
  members?: CourseMembers;
  memberId?: string;
};

type CourseContentItem = NonNullable<Course['content']>['items'][number];

const MAX_COURSE_LOAD_ATTEMPTS = 3;

interface UpdateCourseOptions {
  showSuccessToast?: boolean;
}

/**
 * API class for course creation operations
 */
export class CourseApi extends BaseApiWithErrors {
  course = $state<Course | null>(null);
  inviteRestricted = $state(false);
  get publicConversionOffenders(): NonAutoGradableQuestionOffender[] {
    return publicConversionFlow.offenders;
  }
  set publicConversionOffenders(value: NonAutoGradableQuestionOffender[]) {
    publicConversionFlow.offenders = value;
  }
  group = $state<GroupStore>({
    id: '',
    tutors: [],
    students: [],
    people: [],
    memberId: ''
  });

  isNotFound = $state(false);
  isForbidden = $state(false);
  loadError = $state<string | null>(null);

  override reset() {
    super.reset();
    publicConversionFlow.reset();
  }

  private loadedCourseId = $state<string | null>(null);
  private isCourseDirty = $state(false);
  private inFlightCourseRequest: Promise<Course | null> | null = null;
  private inFlightCourseId = $state<string | null>(null);
  private courseFetchSeq = 0;
  private latestFetchSeqByCourseId = new Map<string, number>();
  private courseLoadFailures = new Map<string, CourseLoadFailure>();
  private courseLoadGeneration = 0;
  private latestLoadedGenerationByCourseId = new Map<string, number>();
  private selectedCourseId: string | null = null;

  /** A rate-limited load is not retried automatically: the user retries once the limit lifts. */
  private recordCourseLoadFailure(courseId: string, fetchError: CourseFetchError | null) {
    const previousAttempts = this.courseLoadFailures.get(courseId)?.attempts ?? 0;
    const attempts = fetchError?.status === 429 ? MAX_COURSE_LOAD_ATTEMPTS : previousAttempts + 1;
    const message = fetchError?.message ?? t.get('snackbar.course_fetch_failed');

    this.courseLoadFailures.set(courseId, { attempts, message });
  }

  /** A load that selects a course the user has since navigated away from must not touch the store. */
  private isAbandonedSelection(courseId: string, options: GetCourseOptions) {
    return !!options.selectsCourse && this.selectedCourseId !== null && this.selectedCourseId !== courseId;
  }

  private isStaleFetch(courseId: string, fetchSeq: number) {
    return this.latestFetchSeqByCourseId.get(courseId) !== fetchSeq;
  }

  private wasEditedSinceFetch(courseId: string, courseAtRequest: Course | null, snapshotAtRequest: string | null) {
    return (
      snapshotAtRequest !== null &&
      courseAtRequest?.id === courseId &&
      this.course?.id === courseId &&
      JSON.stringify(this.course) !== snapshotAtRequest
    );
  }

  /**
   * Whether a fetched course may replace the store: it already holds this course, or it still holds what it held
   * when the request started. A background refresh only replaces an empty store; selecting a course also replaces
   * the course the user is switching away from.
   */
  private selectionMatchesRequest(courseId: string, courseAtRequest: Course | null, selectsCourse: boolean) {
    if (this.course?.id === courseId) return true;

    return this.course === courseAtRequest && (selectsCourse || courseAtRequest === null);
  }

  private async refreshStoredCourseAfterUpdate(courseId: string, changedDuringRequest: boolean) {
    if (changedDuringRequest) return;

    const profileId = get(profile)?.id;
    if (profileId) {
      await this.refreshCourse(courseId, profileId);
    }
  }

  /**
   * Updates a single lesson/exercise/activity item in the local course content store.
   * This avoids list staleness when navigating back from item detail pages.
   */
  updateContentItem(
    itemId: string,
    itemType: ContentType.Lesson | ContentType.Exercise | ContentType.Activity,
    patch: Partial<CourseContentItem>
  ) {
    if (!this.course?.content) return false;

    const content = this.course.content;

    if (content.grouped) {
      let hasUpdatedItem = false;

      const sections = content.sections.map((section) => {
        let sectionHasUpdatedItem = false;
        const items = section.items.map((item) => {
          if (item.id !== itemId || item.type !== itemType) return item;
          sectionHasUpdatedItem = true;
          return {
            ...item,
            ...patch
          };
        });

        if (!sectionHasUpdatedItem) {
          return section;
        }

        hasUpdatedItem = true;
        return {
          ...section,
          items
        };
      });

      if (!hasUpdatedItem) return false;

      this.course = syncProgressionAccessToCourse({
        ...this.course,
        content: {
          ...content,
          sections
        }
      });

      return true;
    }

    let hasUpdatedItem = false;
    const items = content.items.map((item) => {
      if (item.id !== itemId || item.type !== itemType) return item;
      hasUpdatedItem = true;
      return {
        ...item,
        ...patch
      };
    });

    if (!hasUpdatedItem) return false;

    this.course = syncProgressionAccessToCourse({
      ...this.course,
      content: {
        ...content,
        items
      }
    });

    return true;
  }

  /**
   * Removes a single lesson/exercise/activity item from the local course content store.
   * This keeps sidebar lists in sync after delete actions.
   */
  removeContentItem(itemId: string, itemType: ContentType.Lesson | ContentType.Exercise | ContentType.Activity) {
    if (!this.course?.content) return false;

    const content = this.course.content;

    if (content.grouped) {
      let hasRemovedItem = false;

      const sections = content.sections.map((section) => {
        const items = section.items.filter((item) => {
          const shouldRemove = item.id === itemId && item.type === itemType;
          if (shouldRemove) {
            hasRemovedItem = true;
          }
          return !shouldRemove;
        });

        if (items.length === section.items.length) {
          return section;
        }

        return {
          ...section,
          items
        };
      });

      if (!hasRemovedItem) return false;

      this.course = {
        ...this.course,
        content: {
          ...content,
          sections
        }
      };

      return true;
    }

    const items = content.items.filter((item) => !(item.id === itemId && item.type === itemType));

    if (items.length === content.items.length) return false;

    this.course = {
      ...this.course,
      content: {
        ...content,
        items
      }
    };

    return true;
  }

  /**
   * Gets a course by ID
   * @param courseId Course ID
   * @param options.selectsCourse Replace the course in the store with this one, as when the user opens it.
   *   Without it the result only refreshes the store while it holds this course.
   * @returns The course data or null on error
   */
  async get(courseId: string, options: GetCourseOptions = {}) {
    const courseAtRequest = this.course;
    const snapshotAtRequest = courseAtRequest ? JSON.stringify(courseAtRequest) : null;
    const fetchSeq = ++this.courseFetchSeq;
    this.latestFetchSeqByCourseId.set(courseId, fetchSeq);
    let fetchedCourse: Course | null = null;
    this.isNotFound = false;
    this.isForbidden = false;
    this.loadError = null;

    await this.execute<GetCourseRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].$get({
          param: { courseId },
          query: {}
        }),
      logContext: 'fetching course',
      onSuccess: (response) => {
        if (!response.data) return;

        fetchedCourse = response.data;
        if (this.courseFetchSeq !== fetchSeq || this.isAbandonedSelection(courseId, options)) return;

        const supersededFetch = this.isStaleFetch(courseId, fetchSeq);
        const editedDuringFetch = this.wasEditedSinceFetch(courseId, courseAtRequest, snapshotAtRequest);
        const selectionMatches = this.selectionMatchesRequest(courseId, courseAtRequest, !!options.selectsCourse);

        if (!supersededFetch && !editedDuringFetch && selectionMatches) {
          this.course = response.data;
        }
        this.success = true;
        this.errors = {};
        this.isNotFound = false;
        this.isForbidden = false;
        this.loadError = null;
      },
      onError: (error) => {
        options.onFetchError?.({
          status: error.status,
          message: error.message || t.get('snackbar.course_fetch_failed')
        });
        if (this.courseFetchSeq !== fetchSeq || this.isAbandonedSelection(courseId, options)) return;

        this.course = null;

        if (hasErrorCode(error, ErrorCodes.UNAUTHORIZED, ErrorCodes.FORBIDDEN, ErrorCodes.ORG_TEAM_NOT_AUTHORIZED)) {
          this.isForbidden = true;
          return;
        }

        if (hasErrorCode(error, ErrorCodes.COURSE_NOT_FOUND)) {
          this.isNotFound = true;
          return;
        }

        this.loadError = error.message || t.get('snackbar.course_fetch_failed');
        if (error.status !== 429) {
          snackbar.error('snackbar.course_fetch_failed');
        }
      }
    });

    if (this.courseFetchSeq !== fetchSeq) return fetchedCourse;

    return this.course?.id === courseId ? this.course : null;
  }

  /**
   * Ensures the course store is populated for a given courseId.
   * - Fetches from the API the first time per courseId
   * - Reuses store data on subsequent calls
   * - Can be forced to refetch by calling `invalidateCourse(courseId)`
   */
  async ensureCourse(courseId: string, profileId: string) {
    if (!courseId || !profileId) return null;

    this.selectedCourseId = courseId;

    const loadFailure = this.courseLoadFailures.get(courseId);
    if (loadFailure && loadFailure.attempts >= MAX_COURSE_LOAD_ATTEMPTS) {
      this.courseFetchSeq++;
      this.isNotFound = false;
      this.isForbidden = false;
      this.loadError = loadFailure.message;

      return null;
    }

    // Already loaded and not marked stale
    if (!this.isCourseDirty && this.loadedCourseId === courseId && this.course?.id === courseId) {
      return this.course;
    }

    // De-duplicate concurrent requests for the same courseId
    if (this.inFlightCourseRequest && this.inFlightCourseId === courseId) {
      return this.inFlightCourseRequest;
    }

    const request = (async () => {
      const requestGeneration = ++this.courseLoadGeneration;
      let fetchError = null as CourseFetchError | null;
      const course = await this.get(courseId, {
        selectsCourse: true,
        onFetchError: (requestError) => {
          fetchError = requestError;
        }
      });
      if (course?.id !== courseId) {
        const abandonedWithoutError = this.selectedCourseId !== courseId && fetchError === null;
        const supersededBySuccess = (this.latestLoadedGenerationByCourseId.get(courseId) ?? 0) > requestGeneration;
        if (!abandonedWithoutError && !supersededBySuccess) this.recordCourseLoadFailure(courseId, fetchError);

        return null;
      }

      const latestLoadedGeneration = this.latestLoadedGenerationByCourseId.get(courseId) ?? 0;
      this.latestLoadedGenerationByCourseId.set(courseId, Math.max(latestLoadedGeneration, requestGeneration));
      this.courseLoadFailures.delete(courseId);
      if (this.selectedCourseId !== courseId) return null;

      this.setCourse(course, profileId);
      this.loadedCourseId = courseId;
      this.isCourseDirty = false;

      return this.course;
    })();

    this.inFlightCourseRequest = request;
    this.inFlightCourseId = courseId;
    try {
      return await request;
    } finally {
      if (this.inFlightCourseRequest === request) {
        this.inFlightCourseRequest = null;
        this.inFlightCourseId = null;
      }
    }
  }

  /**
   * Marks the currently loaded course as stale.
   * Next call to `ensureCourse(courseId, profileId)` will refetch.
   */
  invalidateCourse(courseId?: string) {
    if (courseId) {
      this.courseLoadFailures.delete(courseId);
    } else {
      this.courseLoadFailures.clear();
    }

    this.isNotFound = false;
    this.isForbidden = false;
    this.loadError = null;

    if (!courseId) {
      this.isCourseDirty = true;
    } else if (this.loadedCourseId === courseId) {
      this.isCourseDirty = true;
    }
  }

  /**
   * Forces a refetch of the course into the store (used after mutations and by retry).
   * A refresh for a course the user has left only clears its failure record, so it cannot replace the open course.
   */
  async refreshCourse(courseId: string, profileId: string) {
    if (this.selectedCourseId !== null && this.selectedCourseId !== courseId) {
      this.courseLoadFailures.delete(courseId);

      return null;
    }

    this.invalidateCourse(courseId);
    return this.ensureCourse(courseId, profileId);
  }

  /**
   * Enrolls the current user in a course (free: direct enroll; paid: requires inviteToken).
   * @param courseId Course ID
   * @param body Optional invite token for paid/invited courses
   * @returns Success data with redirectTo, or undefined on error
   */
  async enroll(courseId: string, body: { inviteToken?: string } = {}) {
    this.inviteRestricted = false;

    return this.execute<EnrollCourseRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].enroll.$post({
          param: { courseId },
          json: body
        }),
      logContext: 'enrolling in course',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: (result) => {
        if (hasErrorCode(result, ErrorCodes.UPGRADE_REQUIRED)) {
          snackbar.error(
            t.get('course.navItem.landing_page.enroll_page.student_limit_reached', {
              orgName: get(currentOrg)?.name ?? ''
            })
          );
        } else if (matchesError(result, { code: ErrorCodes.VALIDATION_ERROR, field: 'certificate.deadline' })) {
          snackbar.error('course.certification.deadline_invalid');
        } else if (hasErrorCode(result, ErrorCodes.FORBIDDEN)) {
          const message = t.get('course.navItem.landing_page.enroll_page.members_only');

          this.errors = { ...this.errors, general: message };
          snackbar.error(message);
        } else if (hasErrorCode(result, ErrorCodes.INVITE_RESTRICTED)) {
          this.inviteRestricted = true;
        } else if (hasErrorCode(result, ErrorCodes.EMAIL_NOT_VERIFIED)) {
          const message = t.get('invite.invitations.verify_to_accept');

          this.errors = { ...this.errors, general: message };
          snackbar.error(message);
        } else {
          snackbar.error(result.message);
        }
      }
    });
  }

  /**
   * Creates a new course with group, group member, and default newsfeed
   * @param fields Course creation fields (title, description, type)
   * @returns The created course data or null on error
   */
  async create(
    fields: { title: string; description: string; type: TCourseType; format?: TCourseFormat },
    onCreated?: (courseId: string, activityId?: string | null) => void
  ) {
    const org = get(currentOrg);

    // Prepare data for validation
    const data = {
      title: fields.title,
      description: fields.description,
      type: fields.type,
      format: fields.format,
      organizationId: org.id,
      compliance: fields.type === 'COMPLIANCE' ? DEFAULT_COMPLIANCE_SETTINGS : undefined
    };

    // Client-side validation
    const result = ZCourseCreate.safeParse(data);
    if (!result.success) {
      this.errors = mapZodErrorsToTranslations(result.error, 'course');
      return null;
    }

    await this.execute<CreateCourseRequest>({
      requestFn: () =>
        classroomio.course.$post({
          json: result.data
        }),
      logContext: 'creating course',
      onSuccess: (response) => {
        if (response.data?.course) {
          const newCourse = response.data.course;
          const activityId =
            'activityId' in response.data && typeof response.data.activityId === 'string'
              ? response.data.activityId
              : null;

          orgNavCountsApi.adjustCount('courses', 1);

          if (onCreated) {
            onCreated(newCourse.id, activityId);
          } else {
            goto(resolve(`/courses/${newCourse.id}`, {}));
            snackbar.success('Course created successfully');
          }

          // Mark as successful
          this.success = true;
          this.errors = {};
        }
      },
      onError: (result) => {
        if (result.field) {
          this.errors[result.field] = result.message;
          snackbar.error(result.message);
        } else {
          this.errors.general = result.message;
          snackbar.error(result.message);
        }
      }
    });
  }

  /**
   * Updates a course
   * @param courseId Course ID
   * @param fields Course update fields
   * @returns The updated course data or null on error
   */
  async update(
    courseId: string,
    fields: TCourseUpdate,
    options: UpdateCourseOptions = {}
  ): Promise<UpdateCourseData | null> {
    const { showSuccessToast = true } = options;

    const result = ZCourseUpdate.safeParse(fields);
    if (!result.success) {
      this.errors = mapZodErrorsToTranslations(result.error, 'course');
      const firstError = this.errors.general ?? Object.values(this.errors).find(Boolean);
      if (firstError) {
        snackbar.error(firstError);
      }
      return null;
    }

    let conversionOffenders: NonAutoGradableQuestionOffender[] = [];

    const courseAtRequest = this.course;
    const snapshotAtRequest = courseAtRequest ? JSON.stringify(courseAtRequest) : null;
    let changedDuringRequest = false;

    const response = await this.execute<UpdateCourseRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].$put({
          param: { courseId },
          json: result.data
        }),
      logContext: 'updating course',
      onSuccess: (response) => {
        if (response.data) {
          if (this.course) {
            changedDuringRequest = snapshotAtRequest !== null && JSON.stringify(this.course) !== snapshotAtRequest;

            if (!changedDuringRequest) {
              Object.assign(this.course, response.data);
            }
          } else {
            this.course = response.data as Course;
          }

          conversionOffenders =
            'conversionBlocked' in response && Array.isArray(response.conversionBlocked)
              ? (response.conversionBlocked as NonAutoGradableQuestionOffender[])
              : [];

          if (conversionOffenders.length > 0) {
            publicConversionFlow.start(courseId, conversionOffenders);
            snackbar.info('snackbar.course_settings.info.conversion_blocked');
          } else if (publicConversionFlow.isActive && publicConversionFlow.courseId === courseId) {
            publicConversionFlow.reset();
          }

          if (showSuccessToast && conversionOffenders.length === 0) {
            snackbar.success('snackbar.course_settings.success.update_successful');
          }
          this.success = true;
          this.errors = {};
        }
      },
      onError: (result) => {
        if (hasErrorCode(result, ErrorCodes.COMPLIANCE_DEADLINE_REQUIRED)) {
          this.errors['certificate.deadline'] = t.get('course.certification.deadline_required');
          snackbar.error('course.certification.deadline_required');
          return;
        }

        if (result.field) {
          this.errors[result.field] = result.message;
          snackbar.error(result.message);
        } else {
          this.errors.general = result.message;
          snackbar.error(result.message);
        }
      }
    });

    const updated = response?.data ?? null;

    if (updated) {
      await this.refreshStoredCourseAfterUpdate(courseId, changedDuringRequest);
    }

    return updated;
  }

  /**
   * Deletes a course (soft delete)
   * @param courseId Course ID
   * @returns The deleted course data or null on error
   */
  async delete(courseId: string) {
    await this.execute<DeleteCourseRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].$delete({
          param: { courseId }
        }),
      logContext: 'deleting course',
      onSuccess: (response) => {
        coursesApi.removeCourseFromLists(courseId);
        orgNavCountsApi.adjustCount('courses', -1);
        if (response.data) {
          snackbar.success('Course deleted successfully');
          this.success = true;
          this.errors = {};
        }
      },
      onError: () => {
        snackbar.error('Failed to delete course');
      }
    });
  }

  /**
   * Gets course progress for a profile
   * @param courseId Course ID
   * @param profileId Profile ID
   * @returns Course progress data or null on error
   */
  async getProgress(courseId: string, profileId: string) {
    return this.execute<GetCourseProgressRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['progress'].$get({
          param: { courseId },
          query: { profileId }
        }),
      logContext: 'fetching course progress',
      onSuccess: (response) => {
        if (response.data) {
          this.success = true;
          this.errors = {};
        }
      },
      onError: () => {
        snackbar.error('Failed to fetch course progress');
      }
    });
  }

  async getCertificationEvaluation(courseId: string) {
    return this.execute<GetCertificationEvaluationRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['certification-evaluation'].$get({
          param: { courseId }
        }),
      logContext: 'fetching certification evaluation',
      onSuccess: (response) => {
        if (response.data) {
          this.success = true;
          this.errors = {};
        }
      },
      onError: () => {
        snackbar.error('Failed to load certification status');
      }
    });
  }

  /**
   * Sets course data and processes related data (group data)
   * @param data Course data
   * @param profileId Profile ID
   */
  setCourse(data: Course, profileId: string) {
    if (!data || !(Object.values(data) && Object.values(data).length)) return;

    this.selectedCourseId = data.id;
    this.isNotFound = false;
    this.isForbidden = false;
    this.loadError = null;

    // Process group data
    if (data.group) {
      const copiedGroup = JSON.parse(JSON.stringify(data.group));
      const groupData: GroupStore = Object.assign(copiedGroup, {
        id: copiedGroup.id,
        tutors: [],
        students: [],
        people: [],
        memberId: data.group.members.find((member) => member.profileId === profileId)?.id || ''
      });

      if (Array.isArray(data.group.members)) {
        for (const member of data.group.members) {
          const roleId = Number(member.roleId || 0);
          if (roleId === ROLE.STUDENT) {
            groupData.students.push(member);
          } else if (member.profile) {
            groupData.tutors.push(member);
          }

          groupData.people.push(member);
        }
      }

      this.group = groupData;
    }

    // Ensure metadata has default values
    if (data.metadata && !Object.values(data.metadata).some((v) => v !== undefined && v !== null && v !== '')) {
      data.metadata = {
        requirements: '',
        description: '',
        goals: '',
        videoUrl: '',
        showDiscount: false,
        discount: 0,
        reward: {
          show: false,
          description: ''
        },
        instructor: {
          name: '',
          role: '',
          coursesNo: 0,
          description: '',
          imgUrl: ''
        },
        allowSelfEnrollment: true,
        isContentGroupingEnabled: true,
        progressionMode: 'free'
      };
    }

    if (data.metadata && data.metadata.isContentGroupingEnabled === undefined) {
      data.metadata.isContentGroupingEnabled = true;
    }

    if (!data.content) {
      data.content = {
        grouped: false,
        sections: [],
        items: []
      };
    }

    if (!data.certificate) {
      data.certificate = {
        isDownloadable: false,
        theme: 'professional'
      };
    }

    if (!data.certificate.theme) {
      data.certificate.theme = 'professional';
    }

    // Set the course data
    this.course = data;
  }

  /**
   * Resolves where a learner should open a course (course vs path vs hub).
   * Data-only; the LMS caller owns navigation. No UI calls this yet.
   * @param courseId Course id to resolve.
   * @returns Redirect target, or null when the lookup fails.
   */
  async resolveLearnerRedirect(courseId: string): Promise<CourseRedirectTarget | null> {
    let target: CourseRedirectTarget | null = null;

    await this.execute<GetCourseRedirectRequest>({
      requestFn: () => classroomio.course[':courseId']['redirect'].$get({ param: { courseId } }),
      logContext: 'resolving course redirect',
      onSuccess: (response) => {
        target = response.data;
      }
    });

    return target;
  }

  /**
   * Creates a payment request
   * @param courseId Course ID
   * @param studentEmail Student email address
   * @param studentFullname Student full name
   */
  async createPaymentRequest(courseId: string, studentEmail: string, studentFullname: string) {
    return this.execute<CreatePaymentRequestRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['payment-request']['$post']({
          param: { courseId },
          json: {
            studentEmail,
            studentFullname
          }
        }),
      logContext: 'creating payment request',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: () => {
        snackbar.error('Failed to send payment request');
      }
    });
  }
}

export const courseApi = /* @__PURE__ */ new CourseApi();
