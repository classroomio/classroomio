import { classroomio, BaseApiWithErrors } from '$lib/utils/services/api';
import type { TCreateLessonFromKbPage } from '@cio/utils/validation/kb';
import type { GetCourseRequest } from '$features/course/utils/types';
import type {
  CiteKbPageRequest,
  ConfirmKbPageLessonsRequest,
  CreateLessonFromKbPageRequest,
  KbLessonTargetSection,
  KbPageLessons,
  KbPageResponseData,
  LessonKbCitations,
  ListKbPageLessonsRequest,
  ListLessonKbCitationsRequest,
  MarkLessonKbCitationReviewedRequest,
  RemoveLessonKbCitationRequest
} from '../utils/types';

/** Lessons written from kb pages: "Used in lessons" on a page, and the pages a lesson cites. */
class KbCitationsApi extends BaseApiWithErrors {
  pageLessons = $state<KbPageLessons | null>(null);
  pageLessonsKbPageId = $state<string | null>(null);
  lessonCitations = $state<LessonKbCitations | null>(null);
  lessonCitationsLessonId = $state<string | null>(null);
  targetCourseSections = $state<KbLessonTargetSection[]>([]);
  private targetCourseId = '';

  async loadPageLessons(kbPageId: string) {
    if (this.pageLessonsKbPageId !== kbPageId) {
      this.pageLessons = null;
      this.pageLessonsKbPageId = kbPageId;
    }

    await this.execute<ListKbPageLessonsRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].lessons.$get({ param: { kbPageId } }),
      onSuccess: (result) => {
        if (this.pageLessonsKbPageId === kbPageId) this.pageLessons = result.data;
      },
      logContext: 'loadKbPageLessons'
    });
  }

  async confirmPageLessons(kbPageId: string) {
    let confirmed = false;

    await this.execute<ConfirmKbPageLessonsRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].lessons.confirm.$post({ param: { kbPageId } }),
      onSuccess: (result) => {
        confirmed = true;
        if (this.pageLessonsKbPageId === kbPageId) this.pageLessons = result.data;
      },
      logContext: 'confirmKbPageLessons'
    });

    return confirmed;
  }

  async createLessonFromPage(kbPageId: string, payload: TCreateLessonFromKbPage) {
    let created = null as KbPageResponseData<CreateLessonFromKbPageRequest> | null;

    await this.execute<CreateLessonFromKbPageRequest>({
      requestFn: () => classroomio.kb[':kbPageId'].lessons.$post({ param: { kbPageId }, json: payload }),
      onSuccess: (result) => {
        created = result.data;
      },
      logContext: 'createLessonFromKbPage'
    });

    if (created && this.pageLessonsKbPageId === kbPageId) {
      void this.loadPageLessons(kbPageId);
    }

    return created;
  }

  /** Sections of the course a new lesson from a page goes into, for the Create lesson dialog. */
  async loadTargetCourseSections(courseId: string) {
    this.targetCourseSections = [];
    this.targetCourseId = courseId;

    await this.execute<GetCourseRequest>({
      requestFn: () => classroomio.course[':courseId'].$get({ param: { courseId }, query: {} }),
      onSuccess: (result) => {
        if (this.targetCourseId !== courseId) return;

        const content = result.data?.content;
        this.targetCourseSections = content?.grouped
          ? content.sections.map((section) => ({ id: section.id, title: section.title ?? '' }))
          : [];
      },
      logContext: 'loadTargetCourseSections'
    });
  }

  private setLessonCitations(lessonId: string, data: LessonKbCitations) {
    if (this.lessonCitationsLessonId === lessonId) this.lessonCitations = data;
  }

  async loadLessonCitations(courseId: string, lessonId: string) {
    if (this.lessonCitationsLessonId !== lessonId) {
      this.lessonCitations = null;
      this.lessonCitationsLessonId = lessonId;
    }

    await this.execute<ListLessonKbCitationsRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId']['kb-citations'].$get({ param: { courseId, lessonId } }),
      onSuccess: (result) => this.setLessonCitations(lessonId, result.data),
      logContext: 'loadLessonKbCitations'
    });
  }

  async citePage(courseId: string, lessonId: string, kbPageId: string) {
    let cited = false;

    await this.execute<CiteKbPageRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId']['kb-citations'].$post({
          param: { courseId, lessonId },
          json: { kbPageId }
        }),
      onSuccess: (result) => {
        cited = true;
        this.setLessonCitations(lessonId, result.data);
      },
      logContext: 'citeKbPage'
    });

    return cited;
  }

  async removeCitation(courseId: string, lessonId: string, citationId: string) {
    await this.execute<RemoveLessonKbCitationRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId']['kb-citations'][':citationId'].$delete({
          param: { courseId, lessonId, citationId }
        }),
      onSuccess: (result) => this.setLessonCitations(lessonId, result.data),
      logContext: 'removeLessonKbCitation'
    });
  }

  async markReviewed(courseId: string, lessonId: string, citationId: string) {
    await this.execute<MarkLessonKbCitationReviewedRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId']['kb-citations'][':citationId'].reviewed.$post({
          param: { courseId, lessonId, citationId }
        }),
      onSuccess: (result) => this.setLessonCitations(lessonId, result.data),
      logContext: 'markLessonKbCitationReviewed'
    });
  }
}

export const kbCitationsApi = new KbCitationsApi();
