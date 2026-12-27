import { ZLessonVideoFollowUpAddBody } from '@cio/utils/validation/lesson-video';

import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { snackbar } from '$features/ui/snackbar/store';

import type {
  AddFollowUpRequest,
  CourseDigDeeperData,
  CourseQuestion,
  DigDeeperFailure,
  FollowUpReview,
  GetCourseDigDeeperRequest,
  RemoveFollowUpRequest,
  ReviewFollowUpRequest,
  SwitchDigDeeperRequest
} from '../utils/dig-deeper-types';
import { toFailure } from '../utils/dig-deeper-utils';

/** The course team's side of students' questions about lesson videos. */
export class CourseDigDeeperApi extends BaseApiWithErrors {
  data = $state<CourseDigDeeperData | null>(null);
  reviewed = $state<CourseQuestion | null>(null);
  review = $state<FollowUpReview | null>(null);
  failure = $state<DigDeeperFailure | null>(null);
  isSaving = $state(false);

  private readonly routes = classroomio.course[':courseId']['dig-deeper'];

  constructor(private readonly courseId: string) {
    super();
  }

  async load() {
    await this.execute<GetCourseDigDeeperRequest>({
      requestFn: () => this.routes.$get({ param: { courseId: this.courseId } }),
      logContext: 'reading what students asked',
      onSuccess: (response) => {
        this.data = response.data;
      }
    });
  }

  async setEnabled(enabled: boolean) {
    this.isSaving = true;

    await this.execute<SwitchDigDeeperRequest>({
      requestFn: () => this.routes.$put({ param: { courseId: this.courseId }, json: { enabled } }),
      logContext: 'switching questions about lesson videos',
      onSuccess: (response) => {
        if (this.data) this.data = { ...this.data, enabled: response.data.enabled };
      },
      onError: () => snackbar.error('lesson_video.dig_deeper.teacher.save_failed')
    });

    this.isSaving = false;
  }

  async openReview(question: CourseQuestion) {
    this.reviewed = question;
    this.review = null;
    this.failure = null;
    this.errors = {};

    await this.execute<ReviewFollowUpRequest>({
      requestFn: () =>
        this.routes.questions[':questionId'].review.$post({
          param: { courseId: this.courseId, questionId: question.id }
        }),
      logContext: 'opening a follow-up for review',
      onSuccess: (response) => {
        if (this.reviewed?.id === question.id) this.review = response.data;
      },
      onError: (error) => {
        if (this.reviewed?.id === question.id) this.failure = toFailure(error, 'video');
      }
    });
  }

  closeReview() {
    this.reviewed = null;
    this.review = null;
  }

  async addToLesson(title: string) {
    const followUpId = this.review?.followUpId;
    if (!followUpId) return;

    const result = ZLessonVideoFollowUpAddBody.safeParse({ title });
    if (!result.success) {
      this.errors = mapZodErrorsToTranslations(result.error);
      return;
    }

    this.isSaving = true;

    await this.execute<AddFollowUpRequest>({
      requestFn: () =>
        this.routes['follow-ups'][':followUpId'].$put({
          param: { courseId: this.courseId, followUpId },
          json: result.data
        }),
      logContext: 'adding a follow-up to a lesson',
      onSuccess: () => {
        this.closeReview();
        snackbar.success('lesson_video.dig_deeper.teacher.added_snackbar');
      },
      onError: () => snackbar.error('lesson_video.dig_deeper.teacher.save_failed')
    });
    await this.load();

    this.isSaving = false;
  }

  async removeFromLesson(followUpId: string) {
    this.isSaving = true;

    await this.execute<RemoveFollowUpRequest>({
      requestFn: () =>
        this.routes['follow-ups'][':followUpId'].$delete({ param: { courseId: this.courseId, followUpId } }),
      logContext: 'removing a follow-up from a lesson',
      onError: () => snackbar.error('lesson_video.dig_deeper.teacher.save_failed')
    });
    await this.load();

    this.isSaving = false;
  }
}
