import { classroomio, BaseApiWithErrors } from '$lib/utils/services/api';
import type { TCreateLessonFromKbPage, TKbPageCitationSettings, TKbPageReadProgress } from '@cio/utils/validation/kb';
import type { GetCourseRequest } from '$features/course/utils/types';
import type {
  CiteKbPageRequest,
  ConfirmKbPageLessonsRequest,
  CreateLessonFromKbPageRequest,
  KbLessonTargetSection,
  KbPageLessons,
  GetLessonKbCitationPageRequest,
  KbPageResponseData,
  LessonKbCitationPage,
  LessonKbCitations,
  ListKbPageLessonsRequest,
  ListLessonKbCitationsRequest,
  MarkLessonKbCitationReviewedRequest,
  RecordLessonKbPageReadRequest,
  RemoveLessonKbCitationRequest,
  UpdateLessonKbCitationRequest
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

  async citePage(courseId: string, lessonId: string, kbPageId: string, settings: TKbPageCitationSettings = {}) {
    let cited = false;

    await this.execute<CiteKbPageRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId']['kb-citations'].$post({
          param: { courseId, lessonId },
          json: { kbPageId, ...settings }
        }),
      onSuccess: (result) => {
        cited = true;
        this.setLessonCitations(lessonId, result.data);
      },
      logContext: 'citeKbPage'
    });

    return cited;
  }

  async updateCitation(courseId: string, lessonId: string, citationId: string, settings: TKbPageCitationSettings) {
    let updated = false;

    await this.execute<UpdateLessonKbCitationRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId']['kb-citations'][':citationId'].$patch({
          param: { courseId, lessonId, citationId },
          json: settings
        }),
      onSuccess: (result) => {
        updated = true;
        this.setLessonCitations(lessonId, result.data);
      },
      logContext: 'updateLessonKbCitation'
    });

    return updated;
  }

  /** The cited page the lesson reader shows, or null when it cannot be opened. */
  async loadCitationPage(courseId: string, lessonId: string, citationId: string) {
    let kbPage: LessonKbCitationPage | null = null;

    await this.execute<GetLessonKbCitationPageRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId']['kb-citations'][':citationId'].page.$get({
          param: { courseId, lessonId, citationId }
        }),
      onSuccess: (result) => {
        kbPage = result.data;
      },
      logContext: 'loadLessonKbCitationPage'
    });

    return kbPage;
  }

  /** Records reading progress. Returns whether the server completed the lesson because of it. */
  async recordRead(courseId: string, lessonId: string, citationId: string, progress: TKbPageReadProgress) {
    let isLessonComplete = false;

    await this.execute<RecordLessonKbPageReadRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId']['kb-citations'][':citationId'].read.$put({
          param: { courseId, lessonId, citationId },
          json: progress
        }),
      onSuccess: (result) => {
        this.setLessonCitations(lessonId, result.data);
        isLessonComplete = result.data.isLessonComplete;
      },
      logContext: 'recordLessonKbPageRead'
    });

    return isLessonComplete;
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
