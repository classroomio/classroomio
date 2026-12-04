import {
  COURSE_BUILD_COURSE_BASES,
  COURSE_BUILD_LAST_RESORT_REASONS,
  type TCourseBuildCourseBasis,
  type TCourseBuildLastResortReason
} from '@cio/utils/constants/course-build';
import { ZCourseImportDraftPayload, type TCourseImportDraftPayload } from '@cio/utils/validation';
import {
  createCourseBuildCourses,
  getCourseBuildCourseById,
  updateCourseBuildCourse,
  withRunningCourseBuildJob
} from '@cio/db/queries/course-build';
import type { TCourseBuildCourse, TCourseBuildJob } from '@cio/db/types';
import type { TCreatedVia } from '@cio/utils/constants/created-via';

import { deleteCourse } from '../course/course';
import { OUTLINE_COPY, type OutlineCopy } from './outline-copy';
import { publishImportDraft } from './publish';

/** The English marker every outline course carries, so no one mistakes it for a finished course. */
export const OUTLINE_MARKER = OUTLINE_COPY.en.marker;

const MAX_DESCRIPTION_CHARS = 300;

export interface LastResortRequest {
  reason: TCourseBuildLastResortReason;
  /** The homepage's one-line description. Pass it only when the site's robots.txt allowed reading the homepage. */
  homepageDescription?: string | null;
}

export interface OutlineInput {
  productName: string;
  locale: string;
  homepageDescription?: string | null;
}

/**
 * The gate's stop reason as the reason a build fell back to an outline: a refusal, a block or a login each get their
 * own sentence for the person, and every other stop means the site had too little to read.
 */
export function lastResortReasonOf(gateReason: string | null | undefined): TCourseBuildLastResortReason {
  switch (gateReason) {
    case 'refuses-ai-input':
    case 'ai-input-refused':
    case 'ai-input-disallowed':
      return 'refuses-ai-input';
    case 'all-sources-blocked':
    case 'login-only':
    case 'no-sources':
      return gateReason;
    default:
      return 'empty';
  }
}

/**
 * Why discovery found nothing to read, from the reasons it skipped each candidate: a site that refuses AI input, a site
 * that blocks or disallows our crawler, or a site with no readable source at all.
 */
export function discoveryStopReason(
  skipped: ReadonlyArray<{ reason: string }>
): 'refuses-ai-input' | 'all-sources-blocked' | 'no-sources' {
  if (skipped.some((entry) => entry.reason === 'ai-input-disallowed')) return 'refuses-ai-input';
  if (skipped.some((entry) => entry.reason === 'blocked' || entry.reason === 'robots-disallowed')) {
    return 'all-sources-blocked';
  }

  return 'no-sources';
}

/** Whether a stored plan names a basis the dashboard knows. */
export function isCourseBasis(value: unknown): value is TCourseBuildCourseBasis {
  return COURSE_BUILD_COURSE_BASES.some((basis) => basis === value);
}

/** Whether a stored plan names a last-resort reason the dashboard knows. */
export function isLastResortReason(value: unknown): value is TCourseBuildLastResortReason {
  return COURSE_BUILD_LAST_RESORT_REASONS.some((reason) => reason === value);
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_DESCRIPTION_CHARS);
}

function withProduct(template: string, product: string): string {
  return template.replaceAll('{product}', () => product);
}

/**
 * A course outline made only from the product's name and, when given, the homepage's own one-line description, written
 * in the course locale (English when ClassroomIO has no course language for it). Every lesson holds a prompt for the
 * author and no product claim, so nothing in it can be wrong about the product.
 */
export function buildOutlineDraft(input: OutlineInput): TCourseImportDraftPayload {
  const product = input.productName.trim();
  const locale = outlineLocale(input.locale);
  const copy: OutlineCopy = OUTLINE_COPY[locale];
  const homepage = input.homepageDescription ? oneLine(input.homepageDescription) : '';
  const description = homepage ? `${copy.marker}. ${homepage}` : `${copy.marker}.`;

  return ZCourseImportDraftPayload.parse({
    course: { title: withProduct(copy.courseTitle, product), description, type: 'SELF_PACED', locale },
    tags: [],
    sections: copy.sections.map((section, index) => ({
      externalId: `s${index + 1}`,
      title: withProduct(section.title, product),
      order: index + 1
    })),
    lessons: copy.sections.flatMap((section, sectionIndex) =>
      section.lessons.map((lesson, lessonIndex) => ({
        externalId: `s${sectionIndex + 1}l${lessonIndex + 1}`,
        sectionExternalId: `s${sectionIndex + 1}`,
        title: withProduct(lesson.title, product),
        order: lessonIndex + 1
      }))
    ),
    lessonLanguages: copy.sections.flatMap((section, sectionIndex) =>
      section.lessons.map((lesson, lessonIndex) => {
        const prompt = withProduct(lesson.prompt, product);
        const content = `<h3>${escapeHtml(copy.marker)}</h3><p>${escapeHtml(prompt)}</p>`;

        return { lessonExternalId: `s${sectionIndex + 1}l${lessonIndex + 1}`, locale, content };
      })
    ),
    sourceReferences: [],
    warnings: []
  });
}

const OUTLINE_FAILURE = {
  status: 'FAILED' as const,
  courseId: null,
  error: { code: 'OUTLINE_FAILED', message: 'The outline course could not be created' }
};

/** Fails the outline's row while its build runs, so a cancel's outcome stands; logs instead of throwing. */
async function failOutlineRow(jobId: string, rowId: string): Promise<void> {
  try {
    await withRunningCourseBuildJob(jobId, (tx) => updateCourseBuildCourse(rowId, OUTLINE_FAILURE, tx));
  } catch (error) {
    console.error('course-build.outline_fail_record_failed', { jobId, rowId, error: String(error) });
  }
}

/** Deletes an outline course that was never filled; logs instead of throwing. */
async function discardOutlineCourse(jobId: string, courseId: string): Promise<void> {
  try {
    await deleteCourse(courseId);
  } catch (error) {
    console.error('course-build.outline_course_delete_failed', { jobId, courseId, error: String(error) });
  }
}

export interface CreateLastResortCourseInput {
  job: TCourseBuildJob;
  productName: string;
  locale: string;
  request: LastResortRequest;
  createdVia: TCreatedVia;
}

export interface ResumeLastResortCourseInput extends CreateLastResortCourseInput {
  row: TCourseBuildCourse;
}

/** The outline's locale: a regional tag resolves to its base language, and anything unsupported stays English. */
function outlineLocale(locale: string): string {
  const base = locale.toLowerCase().split('-')[0];

  return Object.hasOwn(OUTLINE_COPY, base) ? base : 'en';
}

/**
 * Creates the outline course of a build that could read nothing: a build course row marked `outline`, the course in
 * the workspace unpublished, and the row ready. Returns null, and leaves no course behind, when the build stopped
 * running meanwhile. The caller ends the build.
 */
export async function createLastResortCourse(input: CreateLastResortCourseInput): Promise<TCourseBuildCourse | null> {
  const draft = buildOutlineDraft({
    productName: input.productName,
    locale: input.locale,
    homepageDescription: input.request.homepageDescription
  });
  const rowValues = {
    jobId: input.job.id,
    position: 0,
    title: draft.course.title,
    status: 'EXPORTING' as const,
    plan: {
      basis: 'outline',
      reason: input.request.reason,
      sectionsTotal: draft.sections.length,
      lessonsTotal: draft.lessons.length
    },
    sectionsTotal: draft.sections.length,
    sectionsWritten: draft.sections.length
  };
  const created = await withRunningCourseBuildJob(input.job.id, (tx) => createCourseBuildCourses([rowValues], tx));
  const row = created?.[0];
  if (!row) return null;

  return publishOutlineRow({ ...input, row });
}

/**
 * Finishes an outline row a worker left behind: publishes its course again under the same idempotency key, reusing
 * the course an earlier attempt already created, and marks the row ready. A row already ready is left for the caller
 * to settle.
 */
export async function resumeLastResortCourse(input: ResumeLastResortCourseInput): Promise<TCourseBuildCourse | null> {
  const draft = buildOutlineDraft({
    productName: input.productName,
    locale: input.locale,
    homepageDescription: input.request.homepageDescription
  });

  return publishOutlineRow({ ...input, draft });
}

async function publishOutlineRow(
  input: CreateLastResortCourseInput & { row: TCourseBuildCourse; draft?: TCourseImportDraftPayload }
): Promise<TCourseBuildCourse | null> {
  const draft =
    input.draft ??
    buildOutlineDraft({
      productName: input.productName,
      locale: input.locale,
      homepageDescription: input.request.homepageDescription
    });
  const row = input.row;
  let published: Awaited<ReturnType<typeof publishImportDraft>>;
  let createdCourseId: string | null = null;
  try {
    published = await publishImportDraft({
      organizationId: input.job.organizationId,
      profileId: input.job.profileId,
      draft,
      sourceArtifacts: [],
      idempotencyKey: `course-build:${row.id}`,
      createdVia: input.createdVia,
      existingCourseId: row.courseId,
      courseSeedKey: `course-build:${row.id}`,
      onCourseCreated: async (courseId) => {
        createdCourseId = courseId;
        await updateCourseBuildCourse(row.id, { courseId });
      }
    });
  } catch (error) {
    await failOutlineRow(input.job.id, row.id);
    if (createdCourseId) await discardOutlineCourse(input.job.id, createdCourseId);
    throw error;
  }

  const readyPatch = {
    status: 'READY' as const,
    courseId: published.courseId,
    courseImportDraftId: published.courseImportDraftId
  };
  let ready: TCourseBuildCourse | null = null;
  try {
    ready = await withRunningCourseBuildJob(input.job.id, (tx) => updateCourseBuildCourse(row.id, readyPatch, tx));
  } catch (error) {
    console.error('course-build.outline_ready_record_failed', {
      jobId: input.job.id,
      rowId: row.id,
      error: String(error)
    });
  }
  if (ready) return ready;

  const current = await getCourseBuildCourseById(row.id);
  if (current?.status === 'READY') return current;

  await discardOutlineCourse(input.job.id, published.courseId);

  return null;
}
