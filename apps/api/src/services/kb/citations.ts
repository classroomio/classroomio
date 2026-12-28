import type { TBlockChangeAttribution } from '@cio/utils/constants/lesson-version';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { env } from '@cio/core/config/env';
import { enqueueTransactionalEmail } from '@api/services/jobs/email-jobs';
import { KB_PAGE_BLOCK_LOCALE } from '@cio/core/services/block/kb-page-block';
import { completeVideoWatchLessonAfterReadingService } from '@cio/core/services/lesson/lesson';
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
  listKbPagesByIds,
  listLearnerReadableCitedKbPageIds,
  getKbPageReads,
  rebaseKbPageCitations,
  recordKbPageReadProgress,
  updateKbPageCitationSettings,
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
import type { TCreateLessonFromKbPage, TKbPageCitationSettings, TKbPageReadProgress } from '@cio/utils/validation/kb';
import { isOrgTeamRole, resolveKbPageAccess, resolveKbSiteReaderScope } from './access';
import { computeKbPageDrift, isKbPageCitationOutdated, kbPageDriftHighlightBlockIds } from './citation-drift';
import type { KbPageOutdatedLessons } from './verification';
import { copyKbPageBlocksToLesson } from './convert-course';
import { loadReaderKbBlocks } from './public-kb-page';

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
  const highlightBlockIds = kbPageDriftHighlightBlockIds(citingLessons, fingerprint, drift);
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
    highlightBlockIds,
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

const WORDS_PER_MINUTE = 220;
const EXCERPT_LENGTH = 220;

function countWords(plainText: string) {
  return plainText.split(/\s+/).filter(Boolean).length;
}

function toReadingMinutes(plainText: string) {
  return Math.max(1, Math.round(countWords(plainText) / WORDS_PER_MINUTE));
}

/** Seconds a page has to be open before reaching its end counts as reading it: a quarter of its reading time. */
function toMinSecondsOpen(plainText: string) {
  const readingSeconds = (countWords(plainText) / WORDS_PER_MINUTE) * 60;

  return Math.min(30, Math.max(3, Math.round(readingSeconds / 4)));
}

function toExcerpt(plainText: string) {
  const text = plainText.replace(/\s+/g, ' ').trim();
  if (text.length <= EXCERPT_LENGTH) return text;

  const cut = text.slice(0, EXCERPT_LENGTH);

  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : EXCERPT_LENGTH)}…`;
}

function isTeamOnlyKbPage(kbPage: KbPageListRow) {
  return kbPage.spaceVisibility ? kbPage.spaceVisibility === 'team' : kbPage.visibility === 'team';
}

type LessonCitationViewer = {
  organizationId: string;
  userId: string;
  roleId: number | null;
  isTeam: boolean;
};

async function resolveLessonCitationViewer(courseId: string, userId: string): Promise<LessonCitationViewer> {
  const { organizationId, roleId } = await resolveCourseOrganization(courseId, userId);
  const isTeam = roleId !== null && isOrgTeamRole(roleId) && (await isCourseTeamMemberOrOrgAdmin(courseId, userId));

  return { organizationId, userId, roleId, isTeam };
}

/**
 * Whether the viewer may open each cited page from the lesson. Course teachers see the pages they can read in the
 * Knowledge Base; learners see the published, shared pages the lesson cites, team-only ones included.
 */
async function resolveReadableCitedKbPages(
  viewer: LessonCitationViewer,
  lessonId: string,
  kbPages: KbPageListRow[]
): Promise<{ readable: Map<string, KbPageListRow>; learnerReadableIds: Set<string> }> {
  const learnerReadableIds = await listLearnerReadableCitedKbPageIds(lessonId);
  const readable = new Map<string, KbPageListRow>();

  for (const kbPage of kbPages) {
    const canRead = viewer.isTeam
      ? await canReadKbPage(kbPage, viewer.organizationId, viewer.userId, viewer.roleId!)
      : learnerReadableIds.has(kbPage.id);
    if (canRead) readable.set(kbPage.id, kbPage);
  }

  return { readable, learnerReadableIds };
}

async function buildLessonKbCitations(viewer: LessonCitationViewer, lessonId: string) {
  const citations = await listKbPageCitationsForLesson(lessonId);
  if (citations.length === 0 || viewer.roleId === null) {
    return { citations: [], hiddenCount: citations.length };
  }

  const kbPages = await listKbPagesByIds(
    viewer.organizationId,
    citations.map((citation) => citation.kbPageId)
  );
  const { readable, learnerReadableIds } = await resolveReadableCitedKbPages(viewer, lessonId, kbPages);
  const readableCitations = citations.filter((citation) => readable.has(citation.kbPageId));
  const readableIds = readableCitations.map((citation) => citation.kbPageId);
  const fingerprints = await getKbPageFingerprints(readableIds, KB_PAGE_BLOCK_LOCALE);
  const reads = await getKbPageReads(viewer.userId, readableIds);

  return {
    citations: readableCitations.map((citation) => {
      const kbPage = readable.get(citation.kbPageId)!;
      const fingerprint = fingerprints.get(citation.kbPageId)!;
      const drift = computeKbPageDrift([citation], fingerprint);
      const read = reads.get(citation.kbPageId);

      return {
        id: citation.id,
        kbPageId: citation.kbPageId,
        kbPageTitle: citation.kbPageTitle,
        kbPageSlug: kbPage.slug,
        kbPageIcon: citation.kbPageIcon,
        kbPageCoverImageUrl: kbPage.coverImageUrl,
        kbPageSpaceName: kbPage.spaceName,
        kbPageExcerpt: toExcerpt(kbPage.plainText),
        kbPageReadingMinutes: toReadingMinutes(kbPage.plainText),
        kbPageVerifiedUntil: kbPage.verifiedUntil,
        kbPageUpdatedAt: kbPage.updatedAt,
        citedAt: citation.citedAt,
        isRequired: citation.isRequired,
        anchorBlockId: citation.anchorBlockId,
        sortOrder: citation.sortOrder,
        note: citation.note,
        isOutdated: isKbPageCitationOutdated(citation, fingerprint),
        changedBlockCount: drift.changedBlockIds.length + drift.removedBlockCount,
        isVisibleToLearners: learnerReadableIds.has(citation.kbPageId),
        isTeamOnly: isTeamOnlyKbPage(kbPage),
        read: read ? { progress: read.maxProgress, completedAt: read.completedAt } : null
      };
    }),
    hiddenCount: citations.length - readableCitations.length
  };
}

/**
 * The pages a lesson cites that the caller may open, with what a learner needs to pick one: card details, whether it
 * is required, the lesson heading it supports, the caller's reading progress and whether it changed since it was cited.
 */
export async function listLessonKbCitationsService(courseId: string, lessonId: string, userId: string) {
  const viewer = await resolveLessonCitationViewer(courseId, userId);

  return buildLessonKbCitations(viewer, lessonId);
}

/** Cites a page the caller may read, from the same organization as the lesson's course. */
export async function citeKbPageInLessonService(
  courseId: string,
  lessonId: string,
  userId: string,
  kbPageId: string,
  settings: TKbPageCitationSettings = {}
) {
  const { organizationId, roleId } = await resolveCourseOrganization(courseId, userId);
  if (roleId === null) {
    throw new AppError('Page not found', ErrorCodes.KB_PAGE_NOT_FOUND, 404);
  }

  const kbPage = await getCitableKbPage(organizationId, userId, roleId, kbPageId);
  const fingerprint = await fingerprintKbPage(kbPage.id);

  await upsertKbPageCitation({ organizationId, kbPageId: kbPage.id, lessonId, citedBy: userId, fingerprint, settings });

  return listLessonKbCitationsService(courseId, lessonId, userId);
}

/** Changes whether a cited page is required reading, the lesson heading it supports, its order or its note. */
export async function updateLessonKbCitationService(
  courseId: string,
  lessonId: string,
  userId: string,
  citationId: string,
  settings: TKbPageCitationSettings
) {
  const updated = await updateKbPageCitationSettings(citationId, lessonId, settings);
  if (!updated) {
    throw new AppError('Citation not found', ErrorCodes.NOT_FOUND, 404);
  }

  return listLessonKbCitationsService(courseId, lessonId, userId);
}

async function getReadableLessonCitation(viewer: LessonCitationViewer, lessonId: string, citationId: string) {
  const citation = await getKbPageCitationForLesson(citationId, lessonId);
  if (!citation || viewer.roleId === null) {
    throw new AppError('Citation not found', ErrorCodes.NOT_FOUND, 404);
  }

  const [kbPage] = await listKbPagesByIds(viewer.organizationId, [citation.kbPageId]);
  const { readable } = kbPage
    ? await resolveReadableCitedKbPages(viewer, lessonId, [kbPage])
    : { readable: new Map<string, KbPageListRow>() };
  if (!readable.has(citation.kbPageId)) {
    throw new AppError('Citation not found', ErrorCodes.NOT_FOUND, 404);
  }

  return { citation, kbPage };
}

/**
 * A cited page as the lesson reader shows it: its details, its blocks as readers outside the team see them, and the
 * blocks that changed since the lesson cited it.
 */
export async function getLessonKbCitationPageService(
  courseId: string,
  lessonId: string,
  userId: string,
  citationId: string
) {
  const viewer = await resolveLessonCitationViewer(courseId, userId);
  const { citation, kbPage } = await getReadableLessonCitation(viewer, lessonId, citationId);
  const fingerprint = await fingerprintKbPage(kbPage.id);
  const drift = computeKbPageDrift([citation], fingerprint);
  const highlightBlockIds = kbPageDriftHighlightBlockIds([citation], fingerprint, drift);
  const readerScope = viewer.isTeam ? 'team' : resolveKbSiteReaderScope(viewer.roleId);
  const blocks = await loadReaderKbBlocks(viewer.organizationId, readerScope, kbPage.id);

  return {
    citationId: citation.id,
    kbPageId: kbPage.id,
    title: kbPage.title,
    icon: kbPage.icon,
    coverImageUrl: kbPage.coverImageUrl,
    spaceName: kbPage.spaceName,
    ownerFullname: kbPage.ownerFullname,
    verifiedUntil: kbPage.verifiedUntil,
    updatedAt: kbPage.updatedAt,
    readingMinutes: toReadingMinutes(kbPage.plainText),
    isRequired: citation.isRequired,
    note: citation.note,
    isOutdated: isKbPageCitationOutdated(citation, fingerprint),
    changedBlockIds: drift.changedBlockIds,
    highlightBlockIds,
    blocks
  };
}

/**
 * Records how far the caller read a cited page. Reaching the end counts as reading it once the page has been open
 * for a quarter of its reading time (3 to 30 seconds), and completes a video-watch lesson whose videos were already
 * watched once nothing required is left unread. Returns the lesson's citations with the new progress and whether a
 * video-watch lesson is now complete.
 */
export async function recordLessonKbPageReadService(
  courseId: string,
  lessonId: string,
  userId: string,
  citationId: string,
  progress: TKbPageReadProgress
) {
  const viewer = await resolveLessonCitationViewer(courseId, userId);
  const { kbPage } = await getReadableLessonCitation(viewer, lessonId, citationId);
  const fingerprint = await fingerprintKbPage(kbPage.id);

  await recordKbPageReadProgress({
    organizationId: viewer.organizationId,
    kbPageId: kbPage.id,
    profileId: userId,
    lessonId,
    progress: progress.progress,
    reachedEnd: progress.reachedEnd,
    minSecondsOpen: toMinSecondsOpen(kbPage.plainText),
    contentHash: fingerprint.contentHash
  });
  const isLessonComplete = progress.reachedEnd
    ? await completeVideoWatchLessonAfterReadingService(lessonId, userId)
    : false;
  const citations = await buildLessonKbCitations(viewer, lessonId);

  return { ...citations, isLessonComplete };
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
