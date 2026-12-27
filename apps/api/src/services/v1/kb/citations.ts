import type { TBlockChangeAttribution } from '@cio/utils/constants/lesson-version';
import type {
  TPublicApiCiteKbPage,
  TPublicApiCourseLessonParam,
  TPublicApiCreateLessonFromKbPage,
  TPublicApiKbPageParam,
  TPublicApiLessonKbCitationParam,
  TPublicApiUpdateKbPageCitation
} from '@cio/utils/validation/public-api';
import {
  citeKbPageInLessonService,
  confirmKbPageLessonsService,
  createLessonFromKbPageService,
  listKbPageLessonsService,
  listLessonKbCitationsService,
  markLessonKbCitationReviewedService,
  removeLessonKbCitationService,
  updateLessonKbCitationService
} from '@api/services/kb/citations';
import { assertAutomationActor, assertCourseTeamAccess, assertLessonInCourse } from '../shared';
import { resolveKbApiTeamActor } from './actor';

/** Lessons written from a page. Names are returned only for courses the key creator teaches; the rest are counted. */
export async function listPublicApiKbPageLessonsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbPageParam
) {
  const actor = await resolveKbApiTeamActor(orgId, actorId);

  return listKbPageLessonsService(orgId, actor.userId, actor.roleId, params.pageId);
}

/** "Lessons are still right": moves the outdated citations in courses the key creator teaches to the current page. */
export async function confirmPublicApiKbPageLessonsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbPageParam
) {
  const actor = await resolveKbApiTeamActor(orgId, actorId);

  return confirmKbPageLessonsService(orgId, actor.userId, actor.roleId, params.pageId);
}

/** Drafts a lesson from a copy of the page's blocks in a course the key creator teaches, and cites the page. */
export async function createPublicApiLessonFromKbPageService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiKbPageParam,
  payload: TPublicApiCreateLessonFromKbPage,
  attribution: TBlockChangeAttribution = {}
) {
  const actor = await resolveKbApiTeamActor(orgId, actorId);

  return createLessonFromKbPageService(orgId, actor.userId, actor.roleId, params.pageId, payload, attribution);
}

async function resolveLessonCitationActor(orgId: string, actorId: string | null, params: TPublicApiCourseLessonParam) {
  assertAutomationActor(actorId);
  await assertCourseTeamAccess(orgId, actorId, params.courseId);
  await assertLessonInCourse(params.courseId, params.lessonId);

  return actorId;
}

/** The Knowledge Base pages a lesson cites that the key creator can read; course team only. */
export async function listPublicApiLessonKbCitationsService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseLessonParam
) {
  const userId = await resolveLessonCitationActor(orgId, actorId, params);

  return listLessonKbCitationsService(params.courseId, params.lessonId, userId);
}

export async function citePublicApiKbPageInLessonService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseLessonParam,
  payload: TPublicApiCiteKbPage
) {
  const userId = await resolveLessonCitationActor(orgId, actorId, params);

  const { pageId, ...settings } = payload;

  return citeKbPageInLessonService(params.courseId, params.lessonId, userId, pageId, settings);
}

/** Sets whether a cited page is required reading, the lesson heading it supports, its order or its note. */
export async function updatePublicApiLessonKbCitationService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLessonKbCitationParam,
  payload: TPublicApiUpdateKbPageCitation
) {
  const userId = await resolveLessonCitationActor(orgId, actorId, params);

  return updateLessonKbCitationService(params.courseId, params.lessonId, userId, params.citationId, payload);
}

export async function removePublicApiLessonKbCitationService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLessonKbCitationParam
) {
  const userId = await resolveLessonCitationActor(orgId, actorId, params);

  return removeLessonKbCitationService(params.courseId, params.lessonId, userId, params.citationId);
}

/** The teacher checked the lesson against the changed page: the citation moves to the page's current version. */
export async function markPublicApiLessonKbCitationReviewedService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLessonKbCitationParam
) {
  const userId = await resolveLessonCitationActor(orgId, actorId, params);

  return markLessonKbCitationReviewedService(params.courseId, params.lessonId, userId, params.citationId);
}
