import { Readable } from 'node:stream';
import type { TAutomationCourseTagAssignment } from '@cio/utils/validation/tag';
import type { TBlockLocaleCode } from '@cio/utils/validation/block';
import type { TCourseLandingPageUpdate } from '@cio/utils/validation/course';
import { pickTagColor } from '@cio/utils/validation/tag';
import { ErrorCodes } from '@cio/utils/constants';
import { ORG_ANALYTICS_PAGE } from '@cio/utils/constants/analytics-pages';

import type { McpServerConfig } from './config';
import type {
  TPublicApiAttachLessonBlock,
  TPublicApiCreateLessonBlock,
  TPublicApiDuplicateLessonBlock,
  TPublicApiMoveLessonPlacement,
  TPublicApiSetLessonBlockLocale,
  TPublicApiUpdateLessonBlock,
  TPublicApiUpdateLessonPlacement,
  TPublicApiAddExerciseQuestion,
  TPublicApiAddExerciseSection,
  TPublicApiUpdateExerciseQuestionFields,
  TPublicApiUpdateExerciseSectionFields,
  TPublicApiCourseExercisesQuery,
  TPublicApiCoursesQuery,
  TPublicApiCreateCourse,
  TPublicApiCourseMarksQuery,
  TPublicApiCourseSubmissionsQuery,
  TPublicApiCreateCourseExercise,
  TPublicApiExerciseTemplatesQuery,
  TPublicApiCourseTemplatesQuery,
  TPublicApiCreateCourseFromTemplate,
  TPublicApiSaveCourseTemplate,
  TPublicApiSetCourseTemplateSharing,
  TPublicApiGradeCourseSubmission,
  TPublicApiUpdateCourseExercise,
  TPublicApiUpdateCourseSubmission,
  TPublicApiAddCohortMembers,
  TPublicApiAddCourseMember,
  TPublicApiAddCourseToCohort,
  TPublicApiAssignAudienceCourses,
  TPublicApiAttachCourseActivityPackage,
  TPublicApiCourseActivityResultsExportQuery,
  TPublicApiCourseActivityResultsQuery,
  TPublicApiCreateCourseActivity,
  TPublicApiCreateCoursesFromScormPackages,
  TPublicApiCreateScormPackage,
  TPublicApiCreateScormPackageVersion,
  TPublicApiMakeScormPackageVersionCurrent,
  TPublicApiScormPackagesQuery,
  TPublicApiUpdateCourseActivity,
  TPublicApiUpdateCourseActivitySettings,
  TPublicApiAudienceBulkStatus,
  TPublicApiAssignStudentsToCohort,
  TPublicApiAudienceQuery,
  TPublicApiCertificateFileFormat,
  TPublicApiCohortNewsfeedQuery,
  TPublicApiCourseInvitesQuery,
  TPublicApiCourseLessonCommentsQuery,
  TPublicApiCourseLessonHistoryQuery,
  TPublicApiCourseLessonsQuery,
  TPublicApiAnalyticsQueryRequest,
  TPublicApiAnalyticsSnapshotQuery,
  TPublicApiAnalyticsStudentsQuery,
  TPublicApiCourseAnalyticsSnapshotQuery,
  TPublicApiCourseAnalyticsStudentsQuery,
  TPublicApiCourseMarketingQuery,
  TPublicApiCourseMemberAnalyticsQuery,
  TPublicApiMarketingQuery,
  TPublicApiOrganizationOverviewQuery,
  TPublicApiCourseMembersQuery,
  TPublicApiEnrollCourseStudent,
  TPublicApiCreateCourseLessonComment,
  TPublicApiCreateCourseSection,
  TPublicApiDeleteCourseContent,
  TPublicApiLessonLocale,
  TPublicApiReorderCourseContent,
  TPublicApiCloneCourse,
  TPublicApiRelatedCoursesQuery,
  TPublicApiRemindOverdueCohortGoals,
  TPublicApiSetFeaturedCourses,
  TPublicApiSetFeaturedLearningPaths,
  TPublicApiSetLandingHelpSiteLink,
  TPublicApiSetLandingHeroVideo,
  TPublicApiUpdateDomain,
  TPublicApiCreateAcademy,
  TPublicApiConnectCustomDomain,
  TPublicApiSetCourseLessonTranslation,
  TPublicApiUpdateCourseContentLock,
  TPublicApiUpdateCourseSettings,
  TPublicApiUpdateCourseLessonComment,
  TPublicApiUpdateCourseSection,
  TPublicApiAssetThumbnails,
  TPublicApiAssetsQuery,
  TPublicApiUpdateAsset,
  TPublicApiCompleteAssetUploadResponse,
  TPublicApiRegenerateThumbnailsResponse,
  TPublicApiTranscribeAssetResponse,
  TPublicApiTranscriptionHistoryQuery,
  TPublicApiTranscriptionHistoryResponse,
  TPublicApiTranscriptionResponse,
  TPublicApiUpdateTranscription,
  TPublicApiSelectAssetThumbnail,
  TPublicApiCreateAsset,
  TPublicApiCreateImageUpload,
  TPublicApiCreateDocumentUpload,
  TPublicApiCreateAudience,
  TPublicApiEmailTemplateParam,
  TPublicApiEmailTemplateQuery,
  TPublicApiSaveEmailTemplate,
  TPublicApiSendTestEmailTemplate,
  TPublicApiCreateCohort,
  TPublicApiCohortMembersQuery,
  TPublicApiCohortsQuery,
  TPublicApiCreateCohortGoal,
  TPublicApiCreateCohortNewsfeed,
  TPublicApiCreateCohortNewsfeedComment,
  TPublicApiCreateCourseInvite,
  TPublicApiCreateLesson,
  TPublicApiInviteStudentsToCohort,
  TPublicApiListCourseCertificatesQuery,
  TPublicApiEnrolledQuery,
  TPublicApiPaginationQuery,
  TPublicApiRevokeCohortInvite,
  TPublicApiSetCohortInviteLinkRevoked,
  TPublicApiSetCohortReaction,
  TPublicApiTeamQuery,
  TPublicApiWebhookDeliveriesQuery,
  TPublicApiCreateTeamInviteLink,
  TPublicApiInviteTeamMembers,
  TPublicApiUpdateTeamInviteLink,
  TPublicApiUpdateAudience,
  TPublicApiCreateTag,
  TPublicApiCreateTagGroup,
  TPublicApiTagsQuery,
  TPublicApiUpdateTag,
  TPublicApiUpdateTagGroup,
  TPublicApiUpdateCohort,
  TPublicApiUpdateCohortGoal,
  TPublicApiUpdateCohortMember,
  TPublicApiUpdateCohortNewsfeed,
  TPublicApiCertificateMetadata,
  TPublicApiRevokeCertificate,
  TPublicApiUpdateCourseCertificate,
  TPublicApiUpdateCourseMember,
  TPublicApiUpdateLesson,
  TPublicApiUpdateOrganization,
  TPublicApiUpdateOrganizationCustomization,
  TPublicApiUpdateEmailNotifications,
  TPublicApiUpdateTeamMember,
  TPublicApiAddLearningPathCourses,
  TPublicApiAddLearningPathMembers,
  TPublicApiAvailablePathCoursesQuery,
  TPublicApiCreateLearningPath,
  TPublicApiLearningPathsQuery,
  TPublicApiListLearningPathCertificatesQuery,
  TPublicApiPathMembersQuery,
  TPublicApiReorderPathCourses,
  TPublicApiSetLearningPathInviteLinkRevoked,
  TPublicApiUpdateLearningPath,
  TPublicApiUpdateLearningPathMemberRole,
  TPublicApiCreateKbPage,
  TPublicApiCreateKbSpace,
  TPublicApiKbPagesQuery,
  TPublicApiKbSearchQuery,
  TPublicApiReorderKbSpaces,
  TPublicApiUpdateKbPage,
  TPublicApiUpdateKbPageOwner,
  TPublicApiUpdateKbSiteSettings,
  TPublicApiCreateLessonFromKbPage,
  TPublicApiCiteKbPage,
  TPublicApiUpdateKbPageCitation,
  TPublicApiKbAsk,
  TPublicApiUpdateKbSpace,
  TPublicApiVerifyKbPage
} from '@cio/utils/validation/public-api';

type ApiSuccess<T> = {
  success: true;
  data: T;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  meta?: unknown;
  summary?: unknown;
  enrolledTotal?: number;
  counts?: unknown;
};

type ApiFailure = {
  success?: false;
  error?: string;
  message?: string;
  code?: string;
  field?: string;
};

type PaginatedResponse<T> = {
  data: T;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

type TCourseTag = { id: string; name: string; slug: string; color: string };
type TTagGroup = { id: string; name: string; slug: string; tags: TCourseTag[] };

type RequestOptions = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
};

const toPageQuerySuffix = (query: Partial<TPublicApiPaginationQuery>) => {
  const searchParams = new URLSearchParams();
  if (query.page) searchParams.set('page', String(query.page));
  if (query.limit) searchParams.set('limit', String(query.limit));

  return searchParams.toString() ? `?${searchParams.toString()}` : '';
};

const toQuerySuffix = (query: Record<string, string | number | boolean | undefined>) => {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') searchParams.set(key, String(value));
  }

  return searchParams.toString() ? `?${searchParams.toString()}` : '';
};

const learningPathPath = (pathId: string) => `/public-api/v1/learning-paths/${encodeURIComponent(pathId)}`;
const kbSpacePath = (spaceId: string) => `/public-api/v1/kb/spaces/${encodeURIComponent(spaceId)}`;
const kbPagePath = (pageId: string) => `/public-api/v1/kb/pages/${encodeURIComponent(pageId)}`;
const lessonKbCitationsPath = (courseId: string, lessonId: string) =>
  `/public-api/v1/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/kb-citations`;

const toAnalyticsQuerySuffix = (query: { include?: string[]; days?: number; limit?: number }) => {
  const searchParams = new URLSearchParams();
  if (query.include?.length) searchParams.set('include', query.include.join(','));
  if (query.days) searchParams.set('days', String(query.days));
  if (query.limit) searchParams.set('limit', String(query.limit));

  return searchParams.toString() ? `?${searchParams.toString()}` : '';
};

export class ClassroomIoApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public field?: string
  ) {
    super(message);
    this.name = 'ClassroomIoApiError';
  }
}

const MAX_CLIENT_NAME_LENGTH = 80;

export type ClassroomIoApiClientOptions = {
  /** Transport for API calls; defaults to the global fetch. */
  fetch?: typeof fetch;
  /** Sent with every API call, after the built-in headers. */
  headers?: Record<string, string>;
};

export class ClassroomIoApiClient {
  private readonly fetchImpl: typeof fetch;
  private readonly extraHeaders: Record<string, string>;
  private clientName: string | null = null;

  constructor(
    private readonly config: McpServerConfig,
    options: ClassroomIoApiClientOptions = {}
  ) {
    this.fetchImpl = options.fetch ?? fetch;
    this.extraHeaders = options.headers ?? {};
  }

  /**
   * Names the MCP client (its `clientInfo.name`) on every later API call so the server can attribute edits to it.
   * The name is cut to a bounded length and percent-encoded so any Unicode name is a safe header value;
   * a name that cannot be encoded is not sent.
   */
  setClientName(name: string) {
    const bounded = Array.from(name).slice(0, MAX_CLIENT_NAME_LENGTH).join('');

    try {
      this.clientName = encodeURIComponent(bounded);
    } catch {
      this.clientName = null;
    }
  }

  async createCourse(payload: TPublicApiCreateCourse) {
    return this.request('/public-api/v1/courses', { method: 'POST', body: payload });
  }

  async publishCourse(courseId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/publish`, { method: 'POST' });
  }

  async unpublishCourse(courseId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/unpublish`, { method: 'POST' });
  }

  async setCoursePrivacy(courseId: string, isPrivate: boolean) {
    return this.request(`/public-api/v1/courses/${courseId}`, { method: 'PUT', body: { isPrivate } });
  }

  async getCourseStructure(courseId: string) {
    const { draft, ...rest } = await this.request<{ courseId: string; draft: unknown }>(
      `/public-api/v1/courses/${courseId}/structure`,
      { method: 'GET' }
    );

    return { ...rest, structure: draft };
  }

  async getCourseSettings(courseId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/settings`, { method: 'GET' });
  }

  async updateCourseSettings(courseId: string, payload: TPublicApiUpdateCourseSettings) {
    return this.request(`/public-api/v1/courses/${courseId}/settings`, { method: 'PATCH', body: payload });
  }

  async updateCourseLandingPage(courseId: string, payload: TCourseLandingPageUpdate) {
    return this.request(`/course/${courseId}/landing-page`, {
      method: 'PUT',
      body: payload
    });
  }

  async listOrganizationCourses(query: Partial<TPublicApiCoursesQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/courses${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async listCourseExercises(courseId: string, query: Partial<TPublicApiCourseExercisesQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/courses/${courseId}/exercises${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async getCourseExercise(courseId: string, exerciseId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/exercises/${exerciseId}`, { method: 'GET' });
  }

  async createCourseExercise(courseId: string, payload: TPublicApiCreateCourseExercise) {
    return this.request(`/public-api/v1/courses/${courseId}/exercises`, { method: 'POST', body: payload });
  }

  async updateCourseExercise(
    courseId: string,
    exerciseId: string,
    payload: TPublicApiUpdateCourseExercise,
    force = false
  ) {
    const query = force ? '?force=true' : '';

    return this.request(`/public-api/v1/courses/${courseId}/exercises/${exerciseId}${query}`, {
      method: 'PUT',
      body: payload
    });
  }

  async deleteCourseExercise(courseId: string, exerciseId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/exercises/${exerciseId}`, { method: 'DELETE' });
  }

  async addExerciseQuestion(courseId: string, exerciseId: string, payload: TPublicApiAddExerciseQuestion) {
    return this.request(`/public-api/v1/courses/${courseId}/exercises/${exerciseId}/questions`, {
      method: 'POST',
      body: payload
    });
  }

  async updateExerciseQuestion(
    courseId: string,
    exerciseId: string,
    questionId: number,
    payload: TPublicApiUpdateExerciseQuestionFields
  ) {
    return this.request(`/public-api/v1/courses/${courseId}/exercises/${exerciseId}/questions/${questionId}`, {
      method: 'PATCH',
      body: payload
    });
  }

  async deleteExerciseQuestion(courseId: string, exerciseId: string, questionId: number, force: boolean) {
    const query = force ? '?force=true' : '';

    return this.request(`/public-api/v1/courses/${courseId}/exercises/${exerciseId}/questions/${questionId}${query}`, {
      method: 'DELETE'
    });
  }

  async addExerciseSection(courseId: string, exerciseId: string, payload: TPublicApiAddExerciseSection) {
    return this.request(`/public-api/v1/courses/${courseId}/exercises/${exerciseId}/sections`, {
      method: 'POST',
      body: payload
    });
  }

  async updateExerciseSection(
    courseId: string,
    exerciseId: string,
    sectionId: string,
    payload: TPublicApiUpdateExerciseSectionFields
  ) {
    return this.request(`/public-api/v1/courses/${courseId}/exercises/${exerciseId}/sections/${sectionId}`, {
      method: 'PATCH',
      body: payload
    });
  }

  async deleteExerciseSection(courseId: string, exerciseId: string, sectionId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/exercises/${exerciseId}/sections/${sectionId}`, {
      method: 'DELETE'
    });
  }

  async notifyCourseExercise(courseId: string, exerciseId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/exercises/${exerciseId}/notify`, { method: 'POST' });
  }

  async getCourseExerciseNotifyStatus(courseId: string, exerciseId: string, jobId: string, pollCount?: number) {
    const path = `/public-api/v1/courses/${courseId}/exercises/${exerciseId}/notify/${encodeURIComponent(jobId)}`;
    return this.request(`${path}${toQuerySuffix({ pollCount })}`, { method: 'GET' });
  }

  async listExerciseTemplates(query: Partial<TPublicApiExerciseTemplatesQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/exercise-templates${toQuerySuffix(query)}`, { method: 'GET' });
  }

  async getExerciseTemplate(templateId: number) {
    return this.request(`/public-api/v1/exercise-templates/${templateId}`, { method: 'GET' });
  }

  async listCourseTemplates(query: Partial<TPublicApiCourseTemplatesQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/course-templates${toQuerySuffix(query)}`, { method: 'GET' });
  }

  async getCourseTemplate(templateId: string) {
    return this.request(`/public-api/v1/course-templates/${templateId}`, { method: 'GET' });
  }

  async createCourseFromTemplate(templateId: string, payload: TPublicApiCreateCourseFromTemplate) {
    return this.request(`/public-api/v1/course-templates/${templateId}/courses`, { method: 'POST', body: payload });
  }

  async saveCourseAsTemplate(courseId: string, payload: TPublicApiSaveCourseTemplate) {
    return this.request(`/public-api/v1/courses/${courseId}/template`, { method: 'POST', body: payload });
  }

  async setCourseTemplateSharing(templateId: string, payload: TPublicApiSetCourseTemplateSharing) {
    return this.request(`/public-api/v1/course-templates/${templateId}/sharing`, { method: 'PUT', body: payload });
  }

  async pushCourseTemplateUpdates(templateId: string) {
    return this.request(`/public-api/v1/course-templates/${templateId}/push-updates`, { method: 'POST' });
  }

  async listCourseSubmissions(courseId: string, query: Partial<TPublicApiCourseSubmissionsQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/courses/${courseId}/submissions${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async getCourseSubmission(courseId: string, submissionId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/submissions/${submissionId}`, { method: 'GET' });
  }

  async gradeCourseSubmission(courseId: string, submissionId: string, payload: TPublicApiGradeCourseSubmission) {
    return this.request(`/public-api/v1/courses/${courseId}/submissions/${submissionId}/grades`, {
      method: 'PUT',
      body: payload
    });
  }

  async updateCourseSubmission(courseId: string, submissionId: string, payload: TPublicApiUpdateCourseSubmission) {
    return this.request(`/public-api/v1/courses/${courseId}/submissions/${submissionId}`, {
      method: 'PATCH',
      body: payload
    });
  }

  async deleteCourseSubmission(courseId: string, submissionId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/submissions/${submissionId}`, { method: 'DELETE' });
  }

  async getCourseMarks(courseId: string, query: Partial<TPublicApiCourseMarksQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/courses/${courseId}/marks${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  /** Matches tags by name, creating missing ones (and their group) before tagging each course. */
  async tagCourses(payload: TAutomationCourseTagAssignment) {
    const groupName = payload.groupName?.trim() || 'Automation';
    const groups = await this.listAllTagGroups();
    const tagIds = await this.ensureTagIds(groups, payload.tagNames, groupName);
    const courseIds = [...new Set(payload.courseIds)];
    const results: Array<{ courseId: string; tags: TCourseTag[] }> = [];

    for (const courseId of courseIds) {
      try {
        const course =
          payload.mode === 'merge'
            ? await this.addCourseTags(courseId, tagIds)
            : await this.setCourseTags(courseId, tagIds);

        results.push({ courseId, tags: course.tags });
      } catch (error) {
        if (!(error instanceof ClassroomIoApiError)) {
          throw error;
        }

        // Earlier courses keep their new tags, so say which ones are done before failing.
        const tagged = results.map((result) => result.courseId);
        const notTagged = courseIds.slice(tagged.length);
        throw new ClassroomIoApiError(
          `${error.message} (course ${courseId}). Tagged: [${tagged.join(', ')}]. Not tagged: [${notTagged.join(', ')}].`,
          error.status,
          error.code,
          error.field
        );
      }
    }

    return results;
  }

  async setCourseTags(courseId: string, tagIds: string[]) {
    return this.request<{ tags: TCourseTag[] }>(`/public-api/v1/courses/${encodeURIComponent(courseId)}`, {
      method: 'PUT',
      body: { tagIds }
    });
  }

  async addCourseTags(courseId: string, addTagIds: string[]) {
    return this.request<{ tags: TCourseTag[] }>(`/public-api/v1/courses/${encodeURIComponent(courseId)}`, {
      method: 'PUT',
      body: { addTagIds }
    });
  }

  async createTag(payload: TPublicApiCreateTag) {
    return this.request<{ id: string }>('/public-api/v1/tags', { method: 'POST', body: payload });
  }

  async updateTag(tagId: string, payload: TPublicApiUpdateTag) {
    return this.request(`/public-api/v1/tags/${encodeURIComponent(tagId)}`, { method: 'PUT', body: payload });
  }

  async createTagGroup(payload: TPublicApiCreateTagGroup) {
    return this.request<{ id: string }>('/public-api/v1/tags/groups', { method: 'POST', body: payload });
  }

  async updateTagGroup(groupId: string, payload: TPublicApiUpdateTagGroup) {
    return this.request(`/public-api/v1/tags/groups/${encodeURIComponent(groupId)}`, { method: 'PUT', body: payload });
  }

  async listTags(query: Partial<TPublicApiTagsQuery> = {}) {
    const searchParams = new URLSearchParams();
    if (query.page) searchParams.set('page', String(query.page));
    if (query.limit) searchParams.set('limit', String(query.limit));
    if (query.courseId) searchParams.set('courseId', query.courseId);

    const querySuffix = searchParams.toString() ? `?${searchParams.toString()}` : '';
    return this.requestPaginated<TTagGroup[]>(`/public-api/v1/tags${querySuffix}`, { method: 'GET' });
  }

  private async listAllTagGroups(courseId?: string) {
    const groups: TTagGroup[] = [];

    for (let page = 1; ; page++) {
      const result = await this.listTags({ page, limit: 100, courseId });
      groups.push(...result.data);

      if (page >= result.pagination.totalPages) return groups;
    }
  }

  private async ensureTagIds(groups: TTagGroup[], tagNames: string[], groupName: string) {
    // Match by name like POST /tags does; names without a-z or 0-9 all share the slug "tag".
    const nameKey = (name: string) => name.trim().toLowerCase();
    const tagsByName = new Map(
      groups.flatMap((group) => group.tags.map((tag) => [nameKey(tag.name), tag.id] as const))
    );
    let groupId = groups.find((group) => nameKey(group.name) === nameKey(groupName))?.id;
    const tagIds = new Set<string>();

    for (const rawName of tagNames) {
      const name = rawName.trim();
      const existingId = tagsByName.get(nameKey(name));
      if (existingId) {
        tagIds.add(existingId);
        continue;
      }

      groupId ??= await this.createOrReuse(
        () => this.createTagGroup({ name: groupName }),
        ErrorCodes.TAG_GROUP_ALREADY_EXISTS,
        async () => (await this.listAllTagGroups()).find((group) => nameKey(group.name) === nameKey(groupName))?.id
      );
      const tagGroupId = groupId;
      const createdId = await this.createOrReuse(
        () => this.createTag({ name, groupId: tagGroupId, color: pickTagColor(name) }),
        ErrorCodes.TAG_ALREADY_EXISTS,
        async () =>
          (await this.listAllTagGroups())
            .flatMap((group) => group.tags)
            .find((tag) => nameKey(tag.name) === nameKey(name))?.id
      );
      tagsByName.set(nameKey(name), createdId);
      tagIds.add(createdId);
    }

    return [...tagIds];
  }

  // Another call can create the same name between our list and our create; use the one it made.
  private async createOrReuse(
    create: () => Promise<{ id: string }>,
    conflictCode: string,
    find: () => Promise<string | undefined>
  ) {
    try {
      return (await create()).id;
    } catch (error) {
      if (!(error instanceof ClassroomIoApiError) || error.status !== 409 || error.code !== conflictCode) {
        throw error;
      }

      const id = await find();
      if (!id) {
        throw error;
      }

      return id;
    }
  }

  async getCourseCertificate(courseId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/certificate`, { method: 'GET' });
  }

  async updateCourseCertificate(courseId: string, payload: TPublicApiUpdateCourseCertificate) {
    return this.request(`/public-api/v1/courses/${courseId}/certificate`, {
      method: 'PATCH',
      body: payload
    });
  }

  async listCourseCertificates(courseId: string, query: Partial<TPublicApiListCourseCertificatesQuery> = {}) {
    const searchParams = new URLSearchParams();
    if (query.page) searchParams.set('page', String(query.page));
    if (query.limit) searchParams.set('limit', String(query.limit));
    if (query.search) searchParams.set('search', query.search);

    const querySuffix = searchParams.toString() ? `?${searchParams.toString()}` : '';
    return this.requestPaginated(`/public-api/v1/courses/${courseId}/certificates${querySuffix}`, {
      method: 'GET'
    });
  }

  async listCourseCertificateRequests(courseId: string, query: Partial<TPublicApiPaginationQuery> = {}) {
    const querySuffix = toPageQuerySuffix(query);
    return this.requestPaginated(`/public-api/v1/courses/${courseId}/certificate-requests${querySuffix}`, {
      method: 'GET'
    });
  }

  async downloadCourseCertificate(courseId: string, memberId: string, format: TPublicApiCertificateFileFormat) {
    const response = await this.send(
      `/public-api/v1/courses/${courseId}/certificates/${memberId}/download?format=${format}`,
      { method: 'GET' }
    );

    if (!response.ok) {
      const errorPayload = (await response.json().catch(() => null)) as ApiFailure | null;
      throw toApiError(response.status, errorPayload);
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    const mimeType = response.headers.get('content-type') ?? 'application/octet-stream';

    return { base64: bytes.toString('base64'), mimeType };
  }

  async verifyCertificate(code: string) {
    return this.request(`/public-api/v1/certificates/verify/${encodeURIComponent(code)}`, { method: 'GET' });
  }

  async getCertificateDetails(courseId: string, certificateId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/certificates/${certificateId}`, { method: 'GET' });
  }

  async revokeCertificate(courseId: string, certificateId: string, payload: TPublicApiRevokeCertificate) {
    return this.request(`/public-api/v1/courses/${courseId}/certificates/${certificateId}/revoke`, {
      method: 'POST',
      body: payload
    });
  }

  async reinstateCertificate(courseId: string, certificateId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/certificates/${certificateId}/reinstate`, {
      method: 'POST'
    });
  }

  async updateCertificateMetadata(courseId: string, certificateId: string, payload: TPublicApiCertificateMetadata) {
    return this.request(`/public-api/v1/courses/${courseId}/certificates/${certificateId}/metadata`, {
      method: 'PUT',
      body: payload
    });
  }

  // ─── Course Sections, Lessons and Content (public API) ──────────────────

  async listCourseSections(courseId: string, query: Partial<TPublicApiPaginationQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/courses/${courseId}/sections${toPageQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async createCourseSection(courseId: string, payload: TPublicApiCreateCourseSection) {
    return this.request(`/public-api/v1/courses/${courseId}/sections`, { method: 'POST', body: payload });
  }

  async updateCourseSection(courseId: string, sectionId: string, payload: TPublicApiUpdateCourseSection) {
    return this.request(`/public-api/v1/courses/${courseId}/sections/${sectionId}`, { method: 'PUT', body: payload });
  }

  async deleteCourseSection(courseId: string, sectionId: string, force = false) {
    const query = force ? '?force=true' : '';

    return this.request(`/public-api/v1/courses/${courseId}/sections/${sectionId}${query}`, { method: 'DELETE' });
  }

  async listCourseLessons(courseId: string, query: Partial<TPublicApiCourseLessonsQuery> = {}) {
    const searchParams = new URLSearchParams(toPageQuerySuffix(query).slice(1));
    if (query.sectionId) searchParams.set('sectionId', query.sectionId);

    const querySuffix = searchParams.toString() ? `?${searchParams.toString()}` : '';
    return this.requestPaginated(`/public-api/v1/courses/${courseId}/lessons${querySuffix}`, { method: 'GET' });
  }

  async getCourseLesson(courseId: string, lessonId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}`, { method: 'GET' });
  }

  async deleteCourseLesson(courseId: string, lessonId: string, force = false) {
    const query = force ? '?force=true' : '';

    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}${query}`, { method: 'DELETE' });
  }

  async listLessonBlocks(courseId: string, lessonId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/blocks`, { method: 'GET' });
  }

  async createLessonBlock(courseId: string, lessonId: string, payload: TPublicApiCreateLessonBlock) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/blocks`, {
      method: 'POST',
      body: payload
    });
  }

  async attachLessonBlock(courseId: string, lessonId: string, payload: TPublicApiAttachLessonBlock) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/blocks/attach`, {
      method: 'POST',
      body: payload
    });
  }

  async updateLessonBlock(courseId: string, lessonId: string, blockId: string, payload: TPublicApiUpdateLessonBlock) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/blocks/${blockId}`, {
      method: 'PATCH',
      body: payload
    });
  }

  async getLessonHtmlPage(courseId: string, lessonId: string, blockId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/blocks/${blockId}/html`, {
      method: 'GET'
    });
  }

  async setLessonBlockLocale(
    courseId: string,
    lessonId: string,
    blockId: string,
    locale: TBlockLocaleCode,
    payload: TPublicApiSetLessonBlockLocale
  ) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/blocks/${blockId}/locale/${locale}`, {
      method: 'PUT',
      body: payload
    });
  }

  async updateLessonPlacement(
    courseId: string,
    lessonId: string,
    placementId: string,
    payload: TPublicApiUpdateLessonPlacement
  ) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/blocks/placements/${placementId}`, {
      method: 'PATCH',
      body: payload
    });
  }

  async moveLessonPlacement(
    courseId: string,
    lessonId: string,
    placementId: string,
    payload: TPublicApiMoveLessonPlacement
  ) {
    return this.request(
      `/public-api/v1/courses/${courseId}/lessons/${lessonId}/blocks/placements/${placementId}/move`,
      { method: 'PUT', body: payload }
    );
  }

  async removeLessonPlacement(courseId: string, lessonId: string, placementId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/blocks/placements/${placementId}`, {
      method: 'DELETE'
    });
  }

  async duplicateLessonBlock(
    courseId: string,
    lessonId: string,
    blockId: string,
    payload: TPublicApiDuplicateLessonBlock
  ) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/blocks/${blockId}/duplicate`, {
      method: 'POST',
      body: payload
    });
  }

  async notifyCourseLessonSessionUpdate(courseId: string, lessonId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/notify-session-update`, {
      method: 'POST'
    });
  }

  async listCourseLessonTranslations(courseId: string, lessonId: string, locale?: TPublicApiLessonLocale) {
    const querySuffix = locale ? `?locale=${locale}` : '';
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/translations${querySuffix}`, {
      method: 'GET'
    });
  }

  async setCourseLessonTranslation(
    courseId: string,
    lessonId: string,
    locale: TPublicApiLessonLocale,
    payload: TPublicApiSetCourseLessonTranslation
  ) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/translations/${locale}`, {
      method: 'PUT',
      body: payload
    });
  }

  async listCourseLessonHistory(
    courseId: string,
    lessonId: string,
    query: Partial<TPublicApiCourseLessonHistoryQuery>
  ) {
    const searchParams = new URLSearchParams();
    if (query.locale) searchParams.set('locale', query.locale);
    if (query.limit) searchParams.set('limit', String(query.limit));
    if (query.cursor) searchParams.set('cursor', query.cursor);

    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/history?${searchParams.toString()}`, {
      method: 'GET'
    });
  }

  async listCourseLessonComments(
    courseId: string,
    lessonId: string,
    query: Partial<TPublicApiCourseLessonCommentsQuery> = {}
  ) {
    const searchParams = new URLSearchParams();
    if (query.limit) searchParams.set('limit', String(query.limit));
    if (query.cursor) searchParams.set('cursor', query.cursor);

    const querySuffix = searchParams.toString() ? `?${searchParams.toString()}` : '';
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/comments${querySuffix}`, {
      method: 'GET'
    });
  }

  async createCourseLessonComment(courseId: string, lessonId: string, payload: TPublicApiCreateCourseLessonComment) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/comments`, {
      method: 'POST',
      body: payload
    });
  }

  async updateCourseLessonComment(
    courseId: string,
    lessonId: string,
    commentId: number,
    payload: TPublicApiUpdateCourseLessonComment
  ) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/comments/${commentId}`, {
      method: 'PUT',
      body: payload
    });
  }

  async deleteCourseLessonComment(courseId: string, lessonId: string, commentId: number) {
    return this.request(`/public-api/v1/courses/${courseId}/lessons/${lessonId}/comments/${commentId}`, {
      method: 'DELETE'
    });
  }

  async listRelatedCourses(courseId: string, query: Partial<TPublicApiRelatedCoursesQuery> = {}) {
    return this.request(`/public-api/v1/courses/${courseId}/related${toQuerySuffix(query)}`, { method: 'GET' });
  }

  async cloneCourse(courseId: string, payload: TPublicApiCloneCourse) {
    return this.request(`/public-api/v1/courses/${courseId}/clone`, { method: 'POST', body: payload });
  }

  async setFeaturedCourses(payload: TPublicApiSetFeaturedCourses) {
    return this.request('/public-api/v1/organization/landing-page/featured-courses', { method: 'PUT', body: payload });
  }

  async setFeaturedLearningPaths(payload: TPublicApiSetFeaturedLearningPaths) {
    return this.request('/public-api/v1/organization/landing-page/featured-learning-paths', {
      method: 'PUT',
      body: payload
    });
  }

  async setLandingHeroVideo(payload: TPublicApiSetLandingHeroVideo) {
    return this.request('/public-api/v1/organization/landing-page/hero-video', { method: 'PUT', body: payload });
  }

  async setLandingHelpSiteLink(payload: TPublicApiSetLandingHelpSiteLink) {
    return this.request('/public-api/v1/organization/landing-page/help-site-link', { method: 'PUT', body: payload });
  }

  async listAcademies() {
    return this.request('/public-api/v1/organization/academies', { method: 'GET' });
  }

  async createAcademy(payload: TPublicApiCreateAcademy) {
    return this.request('/public-api/v1/organization/academies', { method: 'POST', body: payload });
  }

  async deleteAcademy(academyId: string) {
    return this.request(`/public-api/v1/organization/academies/${encodeURIComponent(academyId)}`, {
      method: 'DELETE'
    });
  }

  async getDomain() {
    return this.request('/public-api/v1/organization/domain', { method: 'GET' });
  }

  async updateDomain(payload: TPublicApiUpdateDomain) {
    return this.request('/public-api/v1/organization/domain', { method: 'PATCH', body: payload });
  }

  async connectCustomDomain(payload: TPublicApiConnectCustomDomain) {
    return this.request('/public-api/v1/organization/domain/custom', { method: 'PUT', body: payload });
  }

  async refreshCustomDomain() {
    return this.request('/public-api/v1/organization/domain/custom/refresh', { method: 'POST' });
  }

  async removeCustomDomain() {
    return this.request('/public-api/v1/organization/domain/custom', { method: 'DELETE' });
  }

  async reorderCourseContent(courseId: string, payload: TPublicApiReorderCourseContent) {
    return this.request(`/public-api/v1/courses/${courseId}/content/reorder`, { method: 'PUT', body: payload });
  }

  async setCourseContentReleased(courseId: string, payload: TPublicApiUpdateCourseContentLock) {
    return this.request(`/public-api/v1/courses/${courseId}/content`, { method: 'PATCH', body: payload });
  }

  async deleteCourseContent(courseId: string, payload: TPublicApiDeleteCourseContent, force = false) {
    const query = force ? '?force=true' : '';

    return this.request(`/public-api/v1/courses/${courseId}/content${query}`, { method: 'DELETE', body: payload });
  }

  // ─── Audience (public API) ──────────────────────────────────────────────

  async listAudienceMembers(query: Partial<TPublicApiAudienceQuery> = {}) {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') searchParams.set(key, String(value));
    }

    const querySuffix = searchParams.toString() ? `?${searchParams.toString()}` : '';
    return this.requestPaginated(`/public-api/v1/audience${querySuffix}`, { method: 'GET' });
  }

  async addAudienceMember(payload: TPublicApiCreateAudience) {
    return this.request('/public-api/v1/audience', { method: 'POST', body: payload });
  }

  async assignAudienceCourses(payload: TPublicApiAssignAudienceCourses) {
    return this.request('/public-api/v1/audience/assign-courses', { method: 'POST', body: payload });
  }

  async setAudienceStatus(payload: TPublicApiAudienceBulkStatus) {
    return this.request('/public-api/v1/audience/bulk-status', { method: 'POST', body: payload });
  }

  async getAudienceMember(memberId: number) {
    return this.request(`/public-api/v1/audience/${memberId}`, { method: 'GET' });
  }

  async updateAudienceMember(memberId: number, payload: TPublicApiUpdateAudience) {
    return this.request(`/public-api/v1/audience/${memberId}`, { method: 'PUT', body: payload });
  }

  async removeAudienceMember(memberId: number) {
    return this.request(`/public-api/v1/audience/${memberId}`, { method: 'DELETE' });
  }

  // ─── Webhook deliveries (public API) ────────────────────────────────────

  async listWebhookDeliveries(query: Partial<TPublicApiWebhookDeliveriesQuery> = {}) {
    return this.request(`/public-api/v1/webhooks/deliveries${toQuerySuffix(query)}`, { method: 'GET' });
  }

  async getWebhookDelivery(deliveryId: string) {
    return this.request(`/public-api/v1/webhooks/deliveries/${encodeURIComponent(deliveryId)}`, { method: 'GET' });
  }

  async redeliverWebhookDelivery(deliveryId: string) {
    return this.request(`/public-api/v1/webhooks/deliveries/${encodeURIComponent(deliveryId)}/redeliver`, {
      method: 'POST'
    });
  }

  // ─── Team (public API) ──────────────────────────────────────────────────

  async listTeamMembers(query: Partial<TPublicApiTeamQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/team${toPageQuerySuffix(query)}`, { method: 'GET' });
  }

  async getTeamMember(memberId: number) {
    return this.request(`/public-api/v1/team/${memberId}`, { method: 'GET' });
  }

  async updateTeamMember(memberId: number, payload: TPublicApiUpdateTeamMember) {
    return this.request(`/public-api/v1/team/${memberId}`, { method: 'PUT', body: payload });
  }

  async inviteTeamMembers(payload: TPublicApiInviteTeamMembers) {
    return this.request('/public-api/v1/team/invites', { method: 'POST', body: payload });
  }

  async removeTeamMember(memberId: number) {
    return this.request(`/public-api/v1/team/${memberId}`, { method: 'DELETE' });
  }

  async getTeamInviteLink(roleId: number) {
    return this.request(`/public-api/v1/team/invite-link?roleId=${roleId}`, { method: 'GET' });
  }

  async createTeamInviteLink(payload: TPublicApiCreateTeamInviteLink) {
    return this.request('/public-api/v1/team/invite-link', { method: 'POST', body: payload });
  }

  async updateTeamInviteLink(payload: TPublicApiUpdateTeamInviteLink) {
    return this.request('/public-api/v1/team/invite-link', { method: 'PATCH', body: payload });
  }

  // ─── Organization (public API) ──────────────────────────────────────────

  async getOrganization() {
    return this.request('/public-api/v1/organization', { method: 'GET' });
  }

  async updateOrganization(payload: TPublicApiUpdateOrganization) {
    return this.request('/public-api/v1/organization', { method: 'PATCH', body: payload });
  }

  async getOrganizationCustomization() {
    return this.request('/public-api/v1/organization/customization', { method: 'GET' });
  }

  async updateOrganizationCustomization(payload: TPublicApiUpdateOrganizationCustomization) {
    return this.request('/public-api/v1/organization/customization', { method: 'PATCH', body: payload });
  }

  async getEmailNotifications() {
    return this.request('/public-api/v1/organization/email-notifications', { method: 'GET' });
  }

  async updateEmailNotifications(payload: TPublicApiUpdateEmailNotifications) {
    return this.request('/public-api/v1/organization/email-notifications', { method: 'PATCH', body: payload });
  }

  // ─── Organization email templates (public API) ──────────────────────────

  async listEmailTemplates(query: Partial<TPublicApiEmailTemplateQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/organization/email-templates${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async getEmailTemplate({ emailId, locale }: TPublicApiEmailTemplateParam) {
    return this.request(`/public-api/v1/organization/email-templates/${emailId}/${locale}`, { method: 'GET' });
  }

  async updateEmailTemplate({ emailId, locale }: TPublicApiEmailTemplateParam, payload: TPublicApiSaveEmailTemplate) {
    return this.request(`/public-api/v1/organization/email-templates/${emailId}/${locale}`, {
      method: 'PUT',
      body: payload
    });
  }

  async resetEmailTemplate({ emailId, locale }: TPublicApiEmailTemplateParam) {
    return this.request(`/public-api/v1/organization/email-templates/${emailId}/${locale}`, { method: 'DELETE' });
  }

  async sendTestEmailTemplate(
    { emailId, locale }: TPublicApiEmailTemplateParam,
    payload: TPublicApiSendTestEmailTemplate
  ) {
    return this.request(`/public-api/v1/organization/email-templates/${emailId}/${locale}/test`, {
      method: 'POST',
      body: payload
    });
  }

  // ─── Course Members (public API) ────────────────────────────────────────

  async listCourseMembers(courseId: string, query: Partial<TPublicApiCourseMembersQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/courses/${courseId}/members${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async addCourseMember(courseId: string, payload: TPublicApiAddCourseMember) {
    return this.request(`/public-api/v1/courses/${courseId}/members`, {
      method: 'POST',
      body: payload
    });
  }

  async enrollCourseStudent(courseId: string, payload: TPublicApiEnrollCourseStudent) {
    return this.request(`/public-api/v1/courses/${courseId}/enrollments`, {
      method: 'POST',
      body: payload
    });
  }

  async getCourseMember(courseId: string, memberId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/members/${memberId}`, { method: 'GET' });
  }

  async updateCourseMember(courseId: string, memberId: string, payload: TPublicApiUpdateCourseMember) {
    return this.request(`/public-api/v1/courses/${courseId}/members/${memberId}`, {
      method: 'PUT',
      body: payload
    });
  }

  async deleteCourseMember(courseId: string, memberId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/members/${memberId}`, { method: 'DELETE' });
  }

  async resetCourseMemberProgress(courseId: string, memberId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/members/${memberId}/reset-progress`, {
      method: 'POST'
    });
  }

  async getCourseMemberAnalytics(
    courseId: string,
    memberId: string,
    query: Partial<TPublicApiCourseMemberAnalyticsQuery> = {}
  ) {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) searchParams.set(key, String(value));
    }

    const querySuffix = searchParams.toString() ? `?${searchParams.toString()}` : '';
    return this.request(`/public-api/v1/courses/${courseId}/members/${memberId}/analytics${querySuffix}`, {
      method: 'GET'
    });
  }

  // ─── Course Invites (public API) ────────────────────────────────────────

  async listCourseInvites(courseId: string, query: Partial<TPublicApiCourseInvitesQuery> = {}) {
    const searchParams = new URLSearchParams();
    if (query.page) searchParams.set('page', String(query.page));
    if (query.limit) searchParams.set('limit', String(query.limit));

    const querySuffix = searchParams.toString() ? `?${searchParams.toString()}` : '';
    return this.requestPaginated(`/public-api/v1/courses/${courseId}/invites${querySuffix}`, { method: 'GET' });
  }

  async createCourseInvite(courseId: string, payload: TPublicApiCreateCourseInvite) {
    return this.request(`/public-api/v1/courses/${courseId}/invites`, {
      method: 'POST',
      body: payload
    });
  }

  async revokeCourseInvite(courseId: string, inviteId: string) {
    return this.request(`/public-api/v1/courses/${courseId}/invites/${inviteId}/revoke`, { method: 'POST' });
  }

  // ─── Cohorts (public API) ────────────────────────────────────────────────

  async listCohorts(query: Partial<TPublicApiCohortsQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/cohorts${toQuerySuffix(query)}`, { method: 'GET' });
  }

  async createCohort(payload: TPublicApiCreateCohort) {
    return this.request('/public-api/v1/cohorts', {
      method: 'POST',
      body: payload
    });
  }

  async getCohort(cohortId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}`, { method: 'GET' });
  }

  async updateCohort(cohortId: string, payload: TPublicApiUpdateCohort) {
    return this.request(`/public-api/v1/cohorts/${cohortId}`, {
      method: 'PUT',
      body: payload
    });
  }

  async deleteCohort(cohortId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}`, { method: 'DELETE' });
  }

  async listCohortMembers(cohortId: string, query: Partial<TPublicApiCohortMembersQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/cohorts/${cohortId}/members${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async addCohortMembers(cohortId: string, payload: TPublicApiAddCohortMembers) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/members`, {
      method: 'POST',
      body: payload
    });
  }

  async updateCohortMember(cohortId: string, memberId: string, payload: TPublicApiUpdateCohortMember) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/members/${memberId}`, {
      method: 'PUT',
      body: payload
    });
  }

  async deleteCohortMember(cohortId: string, memberId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/members/${memberId}`, { method: 'DELETE' });
  }

  async listCohortCourses(cohortId: string, query: Partial<TPublicApiPaginationQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/cohorts/${cohortId}/courses${toPageQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async addCohortCourse(cohortId: string, payload: TPublicApiAddCourseToCohort) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/courses`, {
      method: 'POST',
      body: payload
    });
  }

  async removeCohortCourse(cohortId: string, courseId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/courses/${courseId}`, { method: 'DELETE' });
  }

  async listCohortNewsfeed(cohortId: string, query: Partial<TPublicApiCohortNewsfeedQuery> = {}) {
    const searchParams = new URLSearchParams();
    if (query.cursor) searchParams.set('cursor', query.cursor);
    if (query.limit) searchParams.set('limit', String(query.limit));

    const querySuffix = searchParams.toString() ? `?${searchParams.toString()}` : '';
    return this.request(`/public-api/v1/cohorts/${cohortId}/newsfeed${querySuffix}`, { method: 'GET' });
  }

  async createCohortNewsfeedPost(cohortId: string, payload: TPublicApiCreateCohortNewsfeed) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/newsfeed`, {
      method: 'POST',
      body: payload
    });
  }

  async updateCohortNewsfeedPost(cohortId: string, feedId: string, payload: TPublicApiUpdateCohortNewsfeed) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/newsfeed/${feedId}`, {
      method: 'PUT',
      body: payload
    });
  }

  async setCohortNewsfeedReaction(cohortId: string, feedId: string, payload: TPublicApiSetCohortReaction) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/newsfeed/${feedId}/react`, {
      method: 'PUT',
      body: payload
    });
  }

  async deleteCohortNewsfeedPost(cohortId: string, feedId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/newsfeed/${feedId}`, { method: 'DELETE' });
  }

  async listCohortNewsfeedComments(cohortId: string, feedId: string, query: Partial<TPublicApiPaginationQuery> = {}) {
    return this.requestPaginated(
      `/public-api/v1/cohorts/${cohortId}/newsfeed/${feedId}/comments${toPageQuerySuffix(query)}`,
      { method: 'GET' }
    );
  }

  async createCohortNewsfeedComment(cohortId: string, feedId: string, payload: TPublicApiCreateCohortNewsfeedComment) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/newsfeed/${feedId}/comment`, {
      method: 'POST',
      body: payload
    });
  }

  async deleteCohortNewsfeedComment(cohortId: string, feedId: string, commentId: number) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/newsfeed/${feedId}/comment/${commentId}`, {
      method: 'DELETE'
    });
  }

  async listCohortGoals(cohortId: string, query: Partial<TPublicApiPaginationQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/cohorts/${cohortId}/goals${toPageQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async createCohortGoal(cohortId: string, payload: TPublicApiCreateCohortGoal) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/goals`, {
      method: 'POST',
      body: payload
    });
  }

  async getCohortGoal(cohortId: string, goalId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/goals/${goalId}`, { method: 'GET' });
  }

  async updateCohortGoal(cohortId: string, goalId: string, payload: TPublicApiUpdateCohortGoal) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/goals/${goalId}`, {
      method: 'PUT',
      body: payload
    });
  }

  async archiveCohortGoal(cohortId: string, goalId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/goals/${goalId}/archive`, { method: 'POST' });
  }

  async deleteCohortGoal(cohortId: string, goalId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/goals/${goalId}`, { method: 'DELETE' });
  }

  async evaluateCohortGoal(cohortId: string, goalId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/goals/${goalId}/evaluate`, { method: 'POST' });
  }

  async evaluateAllCohortGoals(cohortId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/goals/evaluate-all`, { method: 'POST' });
  }

  async getOrgGoalsOverview(query: Partial<TPublicApiPaginationQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/cohorts/goals/overview${toPageQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async listMyEnrolledCohorts(query: Partial<TPublicApiPaginationQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/cohorts/enrolled${toPageQuerySuffix(query)}`, { method: 'GET' });
  }

  async listMyCohortGoals(query: Partial<TPublicApiPaginationQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/cohorts/my/goals${toPageQuerySuffix(query)}`, { method: 'GET' });
  }

  async listMyEnrollments(query: Partial<TPublicApiEnrolledQuery> = {}) {
    const json = await this.requestRaw(`/public-api/v1/enrolled${toQuerySuffix(query)}`, { method: 'GET' });

    return { data: json.data, pagination: json.pagination, counts: json.counts };
  }

  async inviteStudentsToCohort(cohortId: string, payload: TPublicApiInviteStudentsToCohort) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/invite`, { method: 'POST', body: payload });
  }

  async revokeCohortInvite(cohortId: string, payload: TPublicApiRevokeCohortInvite) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/invite/revoke`, { method: 'POST', body: payload });
  }

  async assignStudentsToCohort(cohortId: string, payload: TPublicApiAssignStudentsToCohort) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/invite/assign`, { method: 'POST', body: payload });
  }

  async getCohortInviteLink(cohortId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/invite-link`, { method: 'GET' });
  }

  async createCohortInviteLink(cohortId: string) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/invite-link`, { method: 'POST' });
  }

  async setCohortInviteLinkRevoked(cohortId: string, payload: TPublicApiSetCohortInviteLinkRevoked) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/invite-link`, { method: 'PATCH', body: payload });
  }

  async getOrgAnalytics(query: Partial<TPublicApiAnalyticsSnapshotQuery> = {}) {
    return this.request(`/public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async listOrgAnalyticsStudents(query: Partial<TPublicApiAnalyticsStudentsQuery> = {}) {
    return this.requestPaginated(
      `/public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}/students${toQuerySuffix(query)}`,
      {
        method: 'GET'
      }
    );
  }

  async getAnalyticsCatalog() {
    return this.request(`/public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}/catalog`, { method: 'GET' });
  }

  async queryAnalytics(payload: TPublicApiAnalyticsQueryRequest) {
    const json = await this.requestRaw(`/public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}/query`, {
      method: 'POST',
      body: payload
    });

    return { data: json.data, meta: json.meta, pagination: json.pagination };
  }

  async getCourseAnalytics(courseId: string, query: Partial<TPublicApiCourseAnalyticsSnapshotQuery> = {}) {
    return this.request(`/public-api/v1/courses/${courseId}/analytics${toQuerySuffix(query)}`, { method: 'GET' });
  }

  async listCourseAnalyticsStudents(courseId: string, query: Partial<TPublicApiCourseAnalyticsStudentsQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/courses/${courseId}/analytics/students${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async getCohortAnalytics(cohortId: string, query: Partial<TPublicApiAnalyticsSnapshotQuery> = {}) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/analytics${toQuerySuffix(query)}`, { method: 'GET' });
  }

  async listCohortAnalyticsStudents(cohortId: string, query: Partial<TPublicApiAnalyticsStudentsQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/cohorts/${cohortId}/analytics/students${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async getMarketingAnalytics(query: Partial<TPublicApiMarketingQuery> = {}) {
    return this.requestWithMeta(`/public-api/v1/analytics/marketing${toAnalyticsQuerySuffix(query)}`);
  }

  async getCourseMarketingAnalytics(courseId: string, query: Partial<TPublicApiCourseMarketingQuery> = {}) {
    return this.requestWithMeta(
      `/public-api/v1/analytics/marketing/courses/${courseId}${toAnalyticsQuerySuffix(query)}`
    );
  }

  async getComplianceAnalytics() {
    return this.requestWithMeta(`/public-api/v1/analytics/compliance`);
  }

  async listComplianceStudents(query: Partial<TPublicApiPaginationQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/analytics/compliance/students${toPageQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async getOrgOverview(query: Partial<TPublicApiOrganizationOverviewQuery> = {}) {
    return this.requestWithMeta(`/public-api/v1/organization/overview${toAnalyticsQuerySuffix(query)}`);
  }

  async getStudentAnalytics(profileId: string) {
    return this.request(`/public-api/v1/audience/${profileId}/analytics`, { method: 'GET' });
  }

  async remindOverdueCohortGoals(cohortId: string, payload: TPublicApiRemindOverdueCohortGoals) {
    return this.request(`/public-api/v1/cohorts/${cohortId}/goals/remind-overdue`, {
      method: 'POST',
      body: payload
    });
  }

  private send(path: string, options: RequestOptions) {
    return this.fetchImpl(new URL(path, this.config.CLASSROOMIO_API_URL), {
      method: options.method,
      headers: {
        Authorization: `Bearer ${this.config.CLASSROOMIO_API_KEY}`,
        'content-type': 'application/json',
        'user-agent': this.config.CLASSROOMIO_USER_AGENT,
        ...(this.clientName ? { 'x-mcp-client-name': this.clientName } : {}),
        ...this.extraHeaders
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
  }

  // ─── Learning paths (public API) ────────────────────────────────────────

  async listOrgLearningPaths(query: Partial<TPublicApiLearningPathsQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/learning-paths${toQuerySuffix(query)}`, { method: 'GET' });
  }

  async getLearningPath(pathId: string) {
    return this.request(learningPathPath(pathId), { method: 'GET' });
  }

  async createLearningPath(payload: TPublicApiCreateLearningPath) {
    return this.request('/public-api/v1/learning-paths', { method: 'POST', body: payload });
  }

  async updateLearningPath(pathId: string, payload: TPublicApiUpdateLearningPath) {
    return this.request(learningPathPath(pathId), { method: 'PATCH', body: payload });
  }

  async updateLearningPathLandingPage(
    pathId: string,
    payload: Pick<TPublicApiUpdateLearningPath, 'landingPage' | 'heroVideo'>
  ) {
    return this.request(learningPathPath(pathId), { method: 'PATCH', body: payload });
  }

  async deleteLearningPath(pathId: string) {
    return this.request(learningPathPath(pathId), { method: 'DELETE' });
  }

  async listLearningPathAvailableCourses(pathId: string, query: Partial<TPublicApiAvailablePathCoursesQuery> = {}) {
    return this.requestPaginated(`${learningPathPath(pathId)}/available-courses${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async addLearningPathCourses(pathId: string, payload: TPublicApiAddLearningPathCourses) {
    return this.request(`${learningPathPath(pathId)}/courses`, { method: 'POST', body: payload });
  }

  async reorderLearningPathCourses(pathId: string, payload: TPublicApiReorderPathCourses) {
    return this.request(`${learningPathPath(pathId)}/courses/order`, { method: 'PUT', body: payload });
  }

  async removeLearningPathCourse(pathId: string, courseId: string) {
    return this.request(`${learningPathPath(pathId)}/courses/${encodeURIComponent(courseId)}`, {
      method: 'DELETE'
    });
  }

  async listLearningPathMembers(pathId: string, query: Partial<TPublicApiPathMembersQuery> = {}) {
    const json = await this.requestRaw(`${learningPathPath(pathId)}/members${toQuerySuffix(query)}`, {
      method: 'GET'
    });

    return { data: json.data, pagination: json.pagination, enrolledTotal: json.enrolledTotal };
  }

  async addLearningPathMembers(pathId: string, payload: TPublicApiAddLearningPathMembers) {
    return this.request(`${learningPathPath(pathId)}/members`, { method: 'POST', body: payload });
  }

  async getLearningPathBulkEnrollmentStatus(pathId: string, jobId: string, pollCount?: number) {
    const querySuffix = toQuerySuffix({ pollCount });

    return this.request(`${learningPathPath(pathId)}/bulk-enrollment/${encodeURIComponent(jobId)}${querySuffix}`, {
      method: 'GET'
    });
  }

  async getLearningPathMember(pathId: string, memberId: string) {
    return this.request(`${learningPathPath(pathId)}/members/${encodeURIComponent(memberId)}`, { method: 'GET' });
  }

  async updateLearningPathMemberRole(
    pathId: string,
    memberId: string,
    payload: TPublicApiUpdateLearningPathMemberRole
  ) {
    return this.request(`${learningPathPath(pathId)}/members/${encodeURIComponent(memberId)}`, {
      method: 'PATCH',
      body: payload
    });
  }

  async removeLearningPathMember(pathId: string, memberId: string) {
    return this.request(`${learningPathPath(pathId)}/members/${encodeURIComponent(memberId)}`, {
      method: 'DELETE'
    });
  }

  async getLearningPathInviteLink(pathId: string) {
    return this.request(`${learningPathPath(pathId)}/invite-link`, { method: 'GET' });
  }

  async createLearningPathInviteLink(pathId: string) {
    return this.request(`${learningPathPath(pathId)}/invite-link`, { method: 'POST' });
  }

  async setLearningPathInviteLinkRevoked(pathId: string, payload: TPublicApiSetLearningPathInviteLinkRevoked) {
    return this.request(`${learningPathPath(pathId)}/invite-link`, { method: 'PATCH', body: payload });
  }

  async getLearningPathAnalytics(pathId: string) {
    return this.request(`${learningPathPath(pathId)}/analytics`, { method: 'GET' });
  }

  async listLearningPathCertificates(pathId: string, query: Partial<TPublicApiListLearningPathCertificatesQuery> = {}) {
    return this.requestPaginated(`${learningPathPath(pathId)}/certificates${toQuerySuffix(query)}`, {
      method: 'GET'
    });
  }

  async downloadLearningPathCertificate(pathId: string, memberId: string, format: TPublicApiCertificateFileFormat) {
    const response = await this.send(
      `${learningPathPath(pathId)}/certificates/${encodeURIComponent(memberId)}/download?format=${format}`,
      { method: 'GET' }
    );

    if (!response.ok) {
      const errorPayload = (await response.json().catch(() => null)) as ApiFailure | null;
      throw toApiError(response.status, errorPayload);
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    const mimeType = response.headers.get('content-type') ?? 'application/octet-stream';

    return { base64: bytes.toString('base64'), mimeType };
  }

  private async requestRaw<TResponse>(path: string, options: RequestOptions): Promise<ApiSuccess<TResponse>> {
    const response = await this.send(path, options);

    const json = (await response.json().catch(() => null)) as ApiSuccess<TResponse> | ApiFailure | null;

    if (!response.ok) {
      throw toApiError(response.status, json as ApiFailure | null);
    }

    if (!json || typeof json !== 'object' || !('success' in json) || !json.success) {
      throw new ClassroomIoApiError('ClassroomIO returned an invalid response payload', response.status);
    }

    return json;
  }

  // ─── Course activities and SCORM packages (public API) ───────────────────

  private activityPath(courseId: string, activityId?: string) {
    const base = `/public-api/v1/courses/${encodeURIComponent(courseId)}/activities`;

    return activityId ? `${base}/${encodeURIComponent(activityId)}` : base;
  }

  private scormPackagePath(assetId?: string) {
    const base = '/public-api/v1/scorm-packages';

    return assetId ? `${base}/${encodeURIComponent(assetId)}` : base;
  }

  async createCourseActivity(courseId: string, payload: TPublicApiCreateCourseActivity) {
    return this.request(this.activityPath(courseId), { method: 'POST', body: payload });
  }

  async getCourseActivity(courseId: string, activityId: string) {
    return this.request(this.activityPath(courseId, activityId), { method: 'GET' });
  }

  async updateCourseActivity(courseId: string, activityId: string, payload: TPublicApiUpdateCourseActivity) {
    return this.request(this.activityPath(courseId, activityId), { method: 'PUT', body: payload });
  }

  async updateCourseActivitySettings(
    courseId: string,
    activityId: string,
    payload: TPublicApiUpdateCourseActivitySettings
  ) {
    return this.request(`${this.activityPath(courseId, activityId)}/settings`, { method: 'PUT', body: payload });
  }

  async attachCourseActivityPackage(
    courseId: string,
    activityId: string,
    payload: TPublicApiAttachCourseActivityPackage
  ) {
    return this.request(`${this.activityPath(courseId, activityId)}/package`, { method: 'PUT', body: payload });
  }

  async detachCourseActivityPackage(courseId: string, activityId: string) {
    return this.request(`${this.activityPath(courseId, activityId)}/package`, { method: 'DELETE' });
  }

  async deleteCourseActivity(courseId: string, activityId: string) {
    return this.request(this.activityPath(courseId, activityId), { method: 'DELETE' });
  }

  async listCourseActivityResults(
    courseId: string,
    activityId: string,
    query: Partial<TPublicApiCourseActivityResultsQuery> = {}
  ) {
    const suffix = toQuerySuffix({
      page: query.page,
      limit: query.limit,
      sort: query.sort,
      direction: query.direction
    });
    const json = await this.requestRaw(`${this.activityPath(courseId, activityId)}/results${suffix}`, {
      method: 'GET'
    });

    return { data: json.data, summary: json.summary, pagination: json.pagination };
  }

  async exportCourseActivityResults(
    courseId: string,
    activityId: string,
    query: Partial<TPublicApiCourseActivityResultsExportQuery> = {}
  ) {
    const suffix = toQuerySuffix({ sort: query.sort, direction: query.direction });

    return this.request<{ fileName: string; mimeType: 'text/csv'; csv: string }>(
      `${this.activityPath(courseId, activityId)}/results/export${suffix}`,
      { method: 'GET' }
    );
  }

  async getCourseActivityLearnerResults(courseId: string, activityId: string, profileId: string) {
    return this.request(`${this.activityPath(courseId, activityId)}/results/${encodeURIComponent(profileId)}`, {
      method: 'GET'
    });
  }

  async resetCourseActivityLearner(courseId: string, activityId: string, profileId: string) {
    return this.request(`${this.activityPath(courseId, activityId)}/results/${encodeURIComponent(profileId)}/reset`, {
      method: 'POST'
    });
  }

  async convertCourseToStandard(courseId: string) {
    return this.request(`/public-api/v1/courses/${encodeURIComponent(courseId)}/convert-to-standard`, {
      method: 'POST'
    });
  }

  async listScormPackages(query: Partial<TPublicApiScormPackagesQuery> = {}) {
    const suffix = toQuerySuffix({ page: query.page, limit: query.limit, search: query.search });

    return this.requestPaginated(`${this.scormPackagePath()}${suffix}`, { method: 'GET' });
  }

  async getScormPackage(assetId: string) {
    return this.request(this.scormPackagePath(assetId), { method: 'GET' });
  }

  async getScormPackageDownloadUrl(assetId: string) {
    return this.request(`${this.scormPackagePath(assetId)}/download`, { method: 'GET' });
  }

  async createScormPackageUpload(payload: TPublicApiCreateScormPackage) {
    return this.request<{ asset: { id: string }; version: { id: string }; uploadUrl: string }>(
      this.scormPackagePath(),
      { method: 'POST', body: payload }
    );
  }

  async createScormPackageVersion(assetId: string, payload: TPublicApiCreateScormPackageVersion) {
    return this.request<{ unchanged: boolean; version: { id: string }; uploadUrl: string | null }>(
      `${this.scormPackagePath(assetId)}/versions`,
      { method: 'POST', body: payload }
    );
  }

  async processScormPackageVersion(assetId: string, versionId: string) {
    return this.request(`${this.scormPackagePath(assetId)}/versions/${encodeURIComponent(versionId)}/process`, {
      method: 'POST'
    });
  }

  async setScormPackageCurrentVersion(
    assetId: string,
    versionId: string,
    payload: TPublicApiMakeScormPackageVersionCurrent
  ) {
    return this.request(`${this.scormPackagePath(assetId)}/versions/${encodeURIComponent(versionId)}/current`, {
      method: 'POST',
      body: payload
    });
  }

  async createCoursesFromScormPackages(payload: TPublicApiCreateCoursesFromScormPackages) {
    return this.request(`${this.scormPackagePath()}/courses`, { method: 'POST', body: payload });
  }

  // ─── Media and lessons (public API) ──────────────────────────────────────

  async createAssetUpload(payload: TPublicApiCreateAsset) {
    return this.request<{ assetId: string; uploadUrl: string; expiresAt: string }>('/public-api/v1/assets', {
      method: 'POST',
      body: payload
    });
  }

  async createDocumentUpload(payload: TPublicApiCreateDocumentUpload) {
    return this.request<{ assetId: string; uploadUrl: string; expiresAt: string }>('/public-api/v1/assets/documents', {
      method: 'POST',
      body: payload
    });
  }

  async createImageUpload(payload: TPublicApiCreateImageUpload) {
    return this.request<{ url: string; uploadUrl: string; expiresAt: string }>('/public-api/v1/assets/images', {
      method: 'POST',
      body: payload
    });
  }

  async listAssets(query: Partial<TPublicApiAssetsQuery> = {}) {
    const suffix = toQuerySuffix({
      page: query.page,
      limit: query.limit,
      kind: query.kind,
      status: query.status,
      search: query.search
    });

    return this.requestPaginated(`/public-api/v1/assets${suffix}`, { method: 'GET' });
  }

  async getAsset(assetId: string) {
    return this.request(`/public-api/v1/assets/${encodeURIComponent(assetId)}`, { method: 'GET' });
  }

  async updateAsset(assetId: string, payload: TPublicApiUpdateAsset) {
    return this.request(`/public-api/v1/assets/${encodeURIComponent(assetId)}`, { method: 'PATCH', body: payload });
  }

  async deleteAsset(assetId: string) {
    return this.request(`/public-api/v1/assets/${encodeURIComponent(assetId)}`, { method: 'DELETE' });
  }

  async completeAssetUpload(assetId: string) {
    return this.request<TPublicApiCompleteAssetUploadResponse>(
      `/public-api/v1/assets/${encodeURIComponent(assetId)}/complete`,
      { method: 'POST' }
    );
  }

  async getAssetThumbnails(assetId: string) {
    return this.request<TPublicApiAssetThumbnails>(`/public-api/v1/assets/${encodeURIComponent(assetId)}/thumbnails`, {
      method: 'GET'
    });
  }

  async regenerateAssetThumbnails(assetId: string) {
    return this.request<TPublicApiRegenerateThumbnailsResponse>(
      `/public-api/v1/assets/${encodeURIComponent(assetId)}/thumbnails/regenerate`,
      { method: 'POST' }
    );
  }
  async transcribeVideo(assetId: string) {
    return this.request<TPublicApiTranscribeAssetResponse>(
      `/public-api/v1/assets/${encodeURIComponent(assetId)}/transcribe`,
      { method: 'POST' }
    );
  }

  async getTranscriptionSettings() {
    return this.request<TPublicApiTranscriptionResponse>('/public-api/v1/organization/transcription', {
      method: 'GET'
    });
  }

  async getTranscriptionHistory(query: Partial<TPublicApiTranscriptionHistoryQuery> = {}) {
    const suffix = toQuerySuffix({ page: query.page, limit: query.limit });

    return this.request<TPublicApiTranscriptionHistoryResponse>(
      `/public-api/v1/organization/transcription/history${suffix}`,
      {
        method: 'GET'
      }
    );
  }

  async updateTranscriptionSettings(payload: TPublicApiUpdateTranscription) {
    return this.request<TPublicApiTranscriptionResponse>('/public-api/v1/organization/transcription', {
      method: 'PATCH',
      body: payload
    });
  }

  async setAssetThumbnail(assetId: string, payload: TPublicApiSelectAssetThumbnail) {
    return this.request<TPublicApiAssetThumbnails>(`/public-api/v1/assets/${encodeURIComponent(assetId)}/thumbnail`, {
      method: 'PUT',
      body: payload
    });
  }

  async createLesson(courseId: string, payload: Omit<TPublicApiCreateLesson, never>) {
    return this.request(`/public-api/v1/courses/${encodeURIComponent(courseId)}/lessons`, {
      method: 'POST',
      body: payload
    });
  }

  async updateLesson(courseId: string, lessonId: string, payload: Omit<TPublicApiUpdateLesson, never>) {
    return this.request(
      `/public-api/v1/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}`,
      { method: 'PUT', body: payload }
    );
  }

  /** Sends bytes straight to storage. No ClassroomIO header — the URL's signature is the auth. */
  /**
   * Streams a file to storage.
   *
   * `content-length` is set explicitly for two reasons: a stream body would
   * otherwise be sent chunked, and the presigned URL signs that header — so the
   * request must declare exactly the size the reservation was checked against.
   */
  async putToPresignedUrl(
    presignedUrl: string,
    body: Readable,
    contentType: string,
    contentLength: number
  ): Promise<void> {
    const response = await fetch(presignedUrl, {
      method: 'PUT',
      headers: {
        'content-type': contentType,
        'content-length': String(contentLength)
      },
      body: Readable.toWeb(body) as unknown as BodyInit,
      // Required by undici to send a streaming request body.
      duplex: 'half'
    } as RequestInit & { duplex: 'half' });

    if (!response.ok) {
      throw new ClassroomIoApiError(`Upload to storage failed with status ${response.status}`, response.status);
    }
  }

  async listKbSpaces() {
    return this.request('/public-api/v1/kb/spaces', { method: 'GET' });
  }

  async getKbSpace(spaceId: string) {
    return this.request(kbSpacePath(spaceId), { method: 'GET' });
  }

  async createKbSpace(payload: TPublicApiCreateKbSpace) {
    return this.request('/public-api/v1/kb/spaces', { method: 'POST', body: payload });
  }

  async updateKbSpace(spaceId: string, payload: TPublicApiUpdateKbSpace) {
    return this.request(kbSpacePath(spaceId), { method: 'PATCH', body: payload });
  }

  async reorderKbSpaces(payload: TPublicApiReorderKbSpaces) {
    return this.request('/public-api/v1/kb/spaces/order', { method: 'PUT', body: payload });
  }

  async listKbPages(query: Partial<TPublicApiKbPagesQuery> = {}) {
    return this.requestPaginated(`/public-api/v1/kb/pages${toQuerySuffix(query)}`, { method: 'GET' });
  }

  async getKbPage(pageId: string) {
    return this.request(kbPagePath(pageId), { method: 'GET' });
  }

  async createKbPage(payload: TPublicApiCreateKbPage) {
    return this.request('/public-api/v1/kb/pages', { method: 'POST', body: payload });
  }

  async updateKbPage(pageId: string, payload: TPublicApiUpdateKbPage) {
    return this.request(kbPagePath(pageId), { method: 'PATCH', body: payload });
  }

  async deleteKbPage(pageId: string) {
    return this.request(kbPagePath(pageId), { method: 'DELETE' });
  }

  async restoreKbPage(pageId: string) {
    return this.request(`${kbPagePath(pageId)}/restore`, { method: 'POST' });
  }

  async publishKbPage(pageId: string) {
    return this.request(`${kbPagePath(pageId)}/publish`, { method: 'POST' });
  }

  async unpublishKbPage(pageId: string) {
    return this.request(`${kbPagePath(pageId)}/unpublish`, { method: 'POST' });
  }

  async verifyKbPage(pageId: string, payload: TPublicApiVerifyKbPage) {
    return this.request(`${kbPagePath(pageId)}/verification`, { method: 'PUT', body: payload });
  }

  async removeKbPageVerification(pageId: string) {
    return this.request(`${kbPagePath(pageId)}/verification`, { method: 'DELETE' });
  }

  async setKbPageOwner(pageId: string, payload: TPublicApiUpdateKbPageOwner) {
    return this.request(`${kbPagePath(pageId)}/owner`, { method: 'PUT', body: payload });
  }

  async searchKnowledge(query: TPublicApiKbSearchQuery) {
    return this.request(`/public-api/v1/kb/search${toQuerySuffix(query)}`, { method: 'GET' });
  }

  async askKnowledge(payload: TPublicApiKbAsk) {
    return this.request('/public-api/v1/kb/ask', { method: 'POST', body: payload });
  }

  async getKbSiteSettings() {
    return this.request('/public-api/v1/kb/site-settings', { method: 'GET' });
  }

  async updateKbSiteSettings(payload: TPublicApiUpdateKbSiteSettings) {
    return this.request('/public-api/v1/kb/site-settings', { method: 'PATCH', body: payload });
  }

  async detachKbPage(pageId: string) {
    return this.request(`${kbPagePath(pageId)}/source`, { method: 'DELETE' });
  }

  async listKbSources() {
    return this.request('/public-api/v1/kb/sources', { method: 'GET' });
  }

  async getKbSource(sourceId: string) {
    return this.request(`/public-api/v1/kb/sources/${encodeURIComponent(sourceId)}`, { method: 'GET' });
  }

  async syncKbSource(sourceId: string) {
    return this.request(`/public-api/v1/kb/sources/${encodeURIComponent(sourceId)}/sync`, { method: 'POST' });
  }

  async listKbPageLessons(pageId: string) {
    return this.request(`${kbPagePath(pageId)}/lessons`, { method: 'GET' });
  }

  async createLessonFromKbPage(pageId: string, payload: TPublicApiCreateLessonFromKbPage) {
    return this.request(`${kbPagePath(pageId)}/lessons`, { method: 'POST', body: payload });
  }

  async confirmKbPageLessons(pageId: string) {
    return this.request(`${kbPagePath(pageId)}/lessons/confirm`, { method: 'POST' });
  }

  async listLessonKbCitations(courseId: string, lessonId: string) {
    return this.request(lessonKbCitationsPath(courseId, lessonId), { method: 'GET' });
  }

  async citeKbPageInLesson(courseId: string, lessonId: string, payload: TPublicApiCiteKbPage) {
    return this.request(lessonKbCitationsPath(courseId, lessonId), { method: 'POST', body: payload });
  }

  async updateLessonKbCitation(
    courseId: string,
    lessonId: string,
    citationId: string,
    payload: TPublicApiUpdateKbPageCitation
  ) {
    return this.request(`${lessonKbCitationsPath(courseId, lessonId)}/${encodeURIComponent(citationId)}`, {
      method: 'PATCH',
      body: payload
    });
  }

  async unciteKbPageInLesson(courseId: string, lessonId: string, citationId: string) {
    return this.request(`${lessonKbCitationsPath(courseId, lessonId)}/${encodeURIComponent(citationId)}`, {
      method: 'DELETE'
    });
  }

  async markLessonKbCitationReviewed(courseId: string, lessonId: string, citationId: string) {
    return this.request(`${lessonKbCitationsPath(courseId, lessonId)}/${encodeURIComponent(citationId)}/reviewed`, {
      method: 'POST'
    });
  }

  async disconnectKbSource(sourceId: string) {
    return this.request(`/public-api/v1/kb/sources/${encodeURIComponent(sourceId)}`, { method: 'DELETE' });
  }

  private async request<TResponse>(path: string, options: RequestOptions): Promise<TResponse> {
    const json = await this.requestRaw<TResponse>(path, options);
    return json.data;
  }

  private async requestPaginated<TResponse>(
    path: string,
    options: RequestOptions
  ): Promise<PaginatedResponse<TResponse>> {
    const json = await this.requestRaw<TResponse>(path, options);
    if (!json.pagination) {
      throw new ClassroomIoApiError('ClassroomIO returned a response without pagination metadata', 502);
    }

    return { data: json.data, pagination: json.pagination };
  }

  private async requestWithMeta<TResponse>(path: string) {
    const json = await this.requestRaw<TResponse>(path, { method: 'GET' });
    return { data: json.data, meta: json.meta };
  }
}

function toApiError(status: number, errorPayload: ApiFailure | null) {
  return new ClassroomIoApiError(
    errorPayload?.error ?? errorPayload?.message ?? `ClassroomIO request failed with status ${status}`,
    status,
    errorPayload?.code,
    errorPayload?.field
  );
}
