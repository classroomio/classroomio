import type { TBlockChangeAttribution } from '@cio/utils/constants/lesson-version';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { env } from '@cio/core/config/env';
import { enqueueTransactionalEmail } from '@api/services/jobs/email-jobs';
import { KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import { loadKbPageBlocks } from '@cio/core/services/block/block-view';
import { createLesson } from '@cio/core/services/lesson/lesson';
import { deleteLesson } from '@cio/db/queries/lesson';
import {
  deleteKbPageCitation,
  getKbPageById,
  getKbPageCitationForLesson,
  getKbPageFingerprints,
  listKbPageCitationsForLesson,
  listKbPageCitationsForOrganization,
  listKbPageCitingLessons,
  rebaseKbPageCitations,
  upsertKbPageCitation,
  type KbPageCitingLessonRow,
  type KbPageFingerprint,
  type KbPageListRow
} from '@cio/db/queries/kb';
import { getKbPageSharePermission } from '@cio/db/queries/kb/share';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import { getCourseTeachers } from '@cio/db/queries/course';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { getOrganizationById, getOrganizationMemberRoleId } from '@cio/db/queries/organization';
import { getProfileById } from '@cio/db/queries/auth';
import { buildEmailBranding, buildEmailFromName } from '@cio/email';
import { ROLE } from '@cio/utils/constants/roles';
import type { TCreateLessonFromKbPage } from '@cio/utils/validation/kb';
import { isOrgTeamRole, resolveKbPageAccess } from './access';
import { computeKbPageDrift, isKbPageCitationOutdated } from './citation-drift';
import type { KbPageOutdatedLessons } from './verification';
import { copyKbPageBlocksToLesson } from './convert-course';

async function fingerprintKbPage(kbPageId: string): Promise<KbPageFingerprint> {
  const fingerprints = await getKbPageFingerprints([kbPageId], KB_PAGE_BLOCK_LOCALE);

  return fingerprints.get(kbPageId)!;
}

async function canReadKbPage(kbPage: KbPageListRow, organizationId: string, userId: string, roleId: number) {
  const sharePermission = await getKbPageSharePermission(kbPage.id, userId);

  return resolveKbPageAccess({ kbPage, organizationId, userId, roleId, sharePermission }).canRead;
}

/** A workspace page the team member may read. Lesson capture notes and templates cannot be cited. */
async function getCitableKbPage(organizationId: string, userId: string, roleId: number, kbPageId: string) {
  if (!isOrgTeamRole(roleId)) {
    throw new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403);
  }

  const kbPage = await getKbPageById(kbPageId);
  if (!kbPage || !(await canReadKbPage(kbPage, organizationId, userId, roleId))) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  if (kbPage.origin !== 'organization' || kbPage.isTemplate) {
    throw new AppError('Only workspace pages can be cited', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return kbPage;
}

/** The course's organization and the caller's role in it. Course routes carry no organization header. */
async function resolveCourseOrganization(courseId: string, userId: string) {
  const organizationId = await getCourseOrganizationId(courseId);
  if (!organizationId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const roleId = await getOrganizationMemberRoleId(organizationId, userId);

  return { organizationId, roleId };
}

/** Keeps the lessons whose course the caller may edit: an org admin sees all, others only their courses. */
async function filterLessonsByCourseAccess(lessons: KbPageCitingLessonRow[], userId: string, roleId: number) {
  if (roleId === ROLE.ADMIN) {
    return lessons;
  }

  const courseIds = [...new Set(lessons.map((lesson) => lesson.courseId))];
  const allowed = new Set<string>();

  for (const courseId of courseIds) {
    if (await isCourseTeamMemberOrOrgAdmin(courseId, userId)) {
      allowed.add(courseId);
    }
  }

  return lessons.filter((lesson) => allowed.has(lesson.courseId));
}

async function buildKbPageLessons(kbPage: KbPageListRow, organizationId: string, userId: string, roleId: number) {
  const citingLessons = await listKbPageCitingLessons(organizationId, kbPage.id);
  const fingerprint = await fingerprintKbPage(kbPage.id);
  const visibleLessons = await filterLessonsByCourseAccess(citingLessons, userId, roleId);
  const drift = computeKbPageDrift(citingLessons, fingerprint);
  const outdatedLessonCount = citingLessons.filter((lesson) => isKbPageCitationOutdated(lesson, fingerprint)).length;

  const lessons = visibleLessons.map((lesson) => ({
    citationId: lesson.id,
    lessonId: lesson.lessonId,
    lessonTitle: lesson.lessonTitle,
    courseId: lesson.courseId,
    courseTitle: lesson.courseTitle,
    citedAt: lesson.citedAt,
    isOutdated: isKbPageCitationOutdated(lesson, fingerprint)
  }));

  return {
    lessons,
    lessonCount: citingLessons.length,
    hiddenLessonCount: citingLessons.length - visibleLessons.length,
    outdatedLessonCount,
    changedBlockIds: drift.changedBlockIds,
    removedBlockCount: drift.removedBlockCount,
    changedSince: drift.since,
    changedInSource: fingerprint.source?.provider ?? null
  };
}

/** For each page in the organization that changed after lessons cited it, how many of those lessons are outdated. */
export async function countOutdatedLessonsByKbPage(
  organizationId: string
): Promise<Map<string, KbPageOutdatedLessons>> {
  const citations = await listKbPageCitationsForOrganization(organizationId);
  const kbPageIds = [...new Set(citations.map((citation) => citation.kbPageId))];
  const fingerprints = await getKbPageFingerprints(kbPageIds, KB_PAGE_BLOCK_LOCALE);
  const outdated = new Map<string, KbPageOutdatedLessons>();

  for (const citation of citations) {
    const fingerprint = fingerprints.get(citation.kbPageId);
    if (!fingerprint || !isKbPageCitationOutdated(citation, fingerprint)) continue;

    const lessonCount = (outdated.get(citation.kbPageId)?.lessonCount ?? 0) + 1;
    outdated.set(citation.kbPageId, { lessonCount, source: fingerprint.source?.provider ?? null });
  }

  return outdated;
}

/**
 * The lessons written from a page, for the page's details panel and drift notice. Lesson and course names are only
 * returned for courses the caller may edit; the rest are counted.
 */
export async function listKbPageLessonsService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  const kbPage = await getCitableKbPage(organizationId, userId, roleId, kbPageId);

  return buildKbPageLessons(kbPage, organizationId, userId, roleId);
}

function buildKbPageLink(siteName: string, kbPageId: string) {
  const origin = env.DASHBOARD_ORIGIN?.trim().replace(/\/$/, '') || 'http://localhost:5173';

  return `${origin}/org/${siteName}/kb/${kbPageId}`;
}

async function notifyCourseTeachersLessonsConfirmed(params: {
  organizationId: string;
  kbPage: KbPageListRow;
  confirmedBy: string;
  lessons: KbPageCitingLessonRow[];
}) {
  try {
    const organization = await getOrganizationById(params.organizationId);
    if (!organization?.siteName) return;

    const confirmer = await getProfileById(params.confirmedBy);
    const confirmedByName = confirmer?.fullname || confirmer?.email || 'A teammate';
    const branding = buildEmailBranding({
      name: organization.name,
      avatarUrl: organization.avatarUrl,
      theme: organization.theme
    });
    const kbPageLink = buildKbPageLink(organization.siteName, params.kbPage.id);
    const byCourse = new Map<string, KbPageCitingLessonRow[]>();
    for (const lesson of params.lessons) {
      byCourse.set(lesson.courseId, [...(byCourse.get(lesson.courseId) ?? []), lesson]);
    }

    for (const [courseId, lessons] of byCourse) {
      const teachers = await getCourseTeachers({ courseId });
      const recipients = teachers.filter((teacher) => teacher.email && teacher.id !== params.confirmedBy);
      if (recipients.length === 0) continue;

      const lessonTitles = lessons.map((lesson) => lesson.lessonTitle);
      const courseTitle = lessons[0].courseTitle;

      for (const teacher of recipients) {
        await enqueueTransactionalEmail('kbPageLessonsConfirmed', {
          to: teacher.email!,
          fields: {
            kbPageTitle: params.kbPage.title || 'Untitled',
            confirmedByName,
            courseTitle,
            lessonTitles,
            kbPageLink,
            orgName: organization.name,
            branding
          },
          from: buildEmailFromName(`${organization.name} - ClassroomIO`),
          replyTo: 'noreply@classroomio.com',
          idempotencyKey: `kb-page-lessons-confirmed:${params.kbPage.id}:${courseId}:${teacher.id}:${lessons[0].citedContentHash}`,
          preference: { organizationId: params.organizationId, recipientProfileId: teacher.id }
        });
      }
    }
  } catch (error) {
    console.error('notifyCourseTeachersLessonsConfirmed error:', error);
  }
}

/**
 * "Lessons are still right": moves every outdated citation of the page to its current version, and tells the
 * teachers of the affected courses who checked it.
 */
export async function confirmKbPageLessonsService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string
) {
  const kbPage = await getCitableKbPage(organizationId, userId, roleId, kbPageId);
  const citingLessons = await listKbPageCitingLessons(organizationId, kbPageId);
  const fingerprint = await fingerprintKbPage(kbPageId);
  const editableLessons = await filterLessonsByCourseAccess(citingLessons, userId, roleId);
  const outdated = editableLessons.filter((lesson) => isKbPageCitationOutdated(lesson, fingerprint));

  await rebaseKbPageCitations(
    outdated.map((lesson) => lesson.id),
    fingerprint
  );

  if (outdated.length > 0) {
    await notifyCourseTeachersLessonsConfirmed({ organizationId, kbPage, confirmedBy: userId, lessons: outdated });
  }

  return buildKbPageLessons(kbPage, organizationId, userId, roleId);
}

/**
 * Drafts a lesson in a course the caller can edit from a copy of the page's blocks, and records that the lesson was
 * written from the page.
 */
export async function createLessonFromKbPageService(
  organizationId: string,
  userId: string,
  roleId: number,
  kbPageId: string,
  data: TCreateLessonFromKbPage,
  attribution: TBlockChangeAttribution = {}
) {
  const kbPage = await getCitableKbPage(organizationId, userId, roleId, kbPageId);
  const courseOrganizationId = await getCourseOrganizationId(data.courseId);

  if (courseOrganizationId !== organizationId || !(await isCourseTeamMemberOrOrgAdmin(data.courseId, userId))) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const blocks = await loadKbPageBlocks(kbPageId);
  const fingerprint = await fingerprintKbPage(kbPageId);
  const createdVia = attribution.source ? (attribution.source === 'mcp' ? 'mcp' : 'public_api') : undefined;
  const lesson = await createLesson(
    data.courseId,
    { title: data.title, courseId: data.courseId, sectionId: data.sectionId ?? undefined },
    { actorProfileId: userId, createdVia, ...attribution }
  );

  try {
    await copyKbPageBlocksToLesson(lesson.id, blocks, userId, attribution);
    await upsertKbPageCitation({
      organizationId,
      kbPageId: kbPage.id,
      lessonId: lesson.id,
      citedBy: userId,
      fingerprint
    });
  } catch (error) {
    await deleteLesson(lesson.id);
    throw error;
  }

  return { courseId: data.courseId, lessonId: lesson.id };
}

/** The pages a lesson cites that the caller may read, each marked when the page changed after it was cited. */
export async function listLessonKbCitationsService(courseId: string, lessonId: string, userId: string) {
  const { organizationId, roleId } = await resolveCourseOrganization(courseId, userId);
  const citations = await listKbPageCitationsForLesson(lessonId);
  if (citations.length === 0 || roleId === null) {
    return { citations: [], hiddenCount: citations.length };
  }

  const readable: typeof citations = [];
  for (const citation of citations) {
    const kbPage = await getKbPageById(citation.kbPageId);
    if (kbPage && (await canReadKbPage(kbPage, organizationId, userId, roleId))) {
      readable.push(citation);
    }
  }

  const fingerprints = await getKbPageFingerprints(
    readable.map((citation) => citation.kbPageId),
    KB_PAGE_BLOCK_LOCALE
  );

  return {
    citations: readable.map((citation) => {
      const fingerprint = fingerprints.get(citation.kbPageId)!;
      const drift = computeKbPageDrift([citation], fingerprint);

      return {
        id: citation.id,
        kbPageId: citation.kbPageId,
        kbPageTitle: citation.kbPageTitle,
        kbPageIcon: citation.kbPageIcon,
        citedAt: citation.citedAt,
        isOutdated: isKbPageCitationOutdated(citation, fingerprint),
        changedBlockCount: drift.changedBlockIds.length + drift.removedBlockCount
      };
    }),
    hiddenCount: citations.length - readable.length
  };
}

/** Cites a page the caller may read, from the same organization as the lesson's course. */
export async function citeKbPageInLessonService(courseId: string, lessonId: string, userId: string, kbPageId: string) {
  const { organizationId, roleId } = await resolveCourseOrganization(courseId, userId);
  if (roleId === null) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const kbPage = await getCitableKbPage(organizationId, userId, roleId, kbPageId);
  const fingerprint = await fingerprintKbPage(kbPage.id);

  await upsertKbPageCitation({ organizationId, kbPageId: kbPage.id, lessonId, citedBy: userId, fingerprint });

  return listLessonKbCitationsService(courseId, lessonId, userId);
}

export async function removeLessonKbCitationService(
  courseId: string,
  lessonId: string,
  userId: string,
  citationId: string
) {
  const removed = await deleteKbPageCitation(citationId, lessonId);
  if (!removed) {
    throw new AppError('Citation not found', ErrorCodes.NOT_FOUND, 404);
  }

  return listLessonKbCitationsService(courseId, lessonId, userId);
}

/** The teacher checked the lesson against the changed page: the citation moves to the page's current version. */
export async function markLessonKbCitationReviewedService(
  courseId: string,
  lessonId: string,
  userId: string,
  citationId: string
) {
  const citation = await getKbPageCitationForLesson(citationId, lessonId);
  if (!citation) {
    throw new AppError('Citation not found', ErrorCodes.NOT_FOUND, 404);
  }

  const fingerprint = await fingerprintKbPage(citation.kbPageId);
  await rebaseKbPageCitations([citation.id], fingerprint);

  return listLessonKbCitationsService(courseId, lessonId, userId);
}
