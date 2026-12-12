import { getCourse } from '@cio/core/services/course/course';
import { isUserCourseMemberOrOrgAdmin } from '@cio/db/queries/group';
import { ContentType } from '@cio/utils/constants/content';
import { calcCourseCost } from '@cio/utils/functions/course-cost';
import { isSelfEnrollmentAllowed } from '@cio/utils/functions';
import { getCourseOutline } from '@cio/utils/functions/course-content';
import type {
  TPublicSiteCourse,
  TPublicSiteCourseEnrollment,
  TPublicSiteCourseEnrollmentQuery,
  TPublicSiteCoursePayload,
  TPublicSiteCourseQuery,
  TPublicSiteCourseSection
} from '@cio/utils/validation/site';
import { getPublicCourseTreeService } from '@api/services/course/public-course';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { resolvePublicOrganization } from './public';

type TCourseRecord = Awaited<ReturnType<typeof getCourse>>;
type TCourseContent = TCourseRecord['content'];
type TCourseItem = TCourseContent['items'][number];

type TCourseMetadata = {
  requirements?: string | null;
  description?: string | null;
  goals?: string | null;
  skills?: string[] | null;
  tools?: string[] | null;
  discount?: number;
  showDiscount?: boolean;
  paymentEnabled?: boolean;
  sectionDisplay?: Record<string, boolean>;
  certificate?: { templateUrl?: string | null } | null;
  reward?: { show?: boolean; description?: string | null } | null;
  instructor?: {
    name?: string;
    role?: string;
    description?: string;
    imgUrl?: string;
    coursesNo?: number;
  } | null;
  reviews?: Array<{
    id?: number;
    hide?: boolean;
    name?: string;
    avatar_url?: string;
    rating?: number;
    created_at?: number | string;
    description?: string;
  }> | null;
};

const UNGROUPED_SECTION_ID = 'ungrouped';

function toItem(item: TCourseItem) {
  return {
    id: item.id,
    title: item.title ?? '',
    kind: item.type === ContentType.Exercise ? ('exercise' as const) : ('lesson' as const)
  };
}

function toSections(course: TCourseRecord): TPublicSiteCourseSection[] {
  const { content } = course;

  if (!content.grouped) {
    if (content.items.length === 0) return [];

    return [{ id: UNGROUPED_SECTION_ID, title: course.title ?? '', items: content.items.map(toItem) }];
  }

  return getCourseOutline(content).map((entry) => {
    if (entry.kind === 'section') {
      return {
        id: entry.section.id,
        title: entry.section.title ?? course.title ?? '',
        items: entry.section.items.map(toItem)
      };
    }

    const item = toItem(entry.item);

    return { id: 'standalone-' + item.id, title: item.title, items: [], standalone: item.kind };
  });
}

function toTimestamp(value: number | string | undefined): number | null {
  if (value === undefined) return null;

  const timestamp = new Date(value).getTime();

  return Number.isNaN(timestamp) ? null : timestamp;
}

function toPublicCourse(course: TCourseRecord, publicFirstItemSlug: string | null): TPublicSiteCourse {
  const metadata = (course.metadata ?? {}) as TCourseMetadata;
  const instructor = metadata.instructor;
  const certificate = course as { certificate?: { design?: { templateId?: string | null } | null } | null };
  const hasCertificate = Boolean(metadata.certificate?.templateUrl || certificate.certificate?.design?.templateId);
  const costSource = { cost: course.cost, metadata };

  return {
    id: course.id,
    slug: course.slug ?? '',
    title: course.title ?? '',
    description: course.description ?? '',
    bannerImage: course.bannerImage || null,
    type: course.type ?? null,
    currency: course.currency ?? 'USD',
    cost: calcCourseCost(costSource),
    discount: metadata.discount ?? 0,
    showDiscount: metadata.showDiscount ?? false,
    reward: metadata.reward?.show ? { show: true, description: metadata.reward.description ?? '' } : null,
    isSelfEnrollmentOpen: isSelfEnrollmentAllowed(course.metadata),
    certificateTemplateUrl: metadata.certificate?.templateUrl || null,
    hasCertificate,
    requirements: metadata.requirements || null,
    overview: metadata.description || null,
    goals: metadata.goals || null,
    skills: metadata.skills ?? [],
    tools: metadata.tools ?? [],
    instructor: instructor
      ? {
          name: instructor.name?.trim() ?? '',
          role: instructor.role || null,
          imgUrl: instructor.imgUrl || null,
          description: instructor.description || null,
          coursesNo: instructor.coursesNo || null
        }
      : null,
    reviews: (metadata.reviews ?? [])
      .filter((review) => !review?.hide)
      .map((review, index) => ({
        id: String(review.id ?? index),
        name: review.name ?? '',
        avatarUrl: review.avatar_url ?? '',
        rating: review.rating ?? 0,
        description: review.description ?? '',
        createdAt: toTimestamp(review.created_at)
      })),
    sectionDisplay: metadata.sectionDisplay ?? {},
    grouped: course.content.grouped,
    sections: toSections(course),
    publicFirstItemSlug
  };
}

async function findPublishedOrgCourse(orgId: string, slug: string): Promise<TCourseRecord | null> {
  try {
    const course = await getCourse(undefined, slug);

    const courseOrgId = 'org' in course ? course.org?.id : undefined;

    if (!course.isPublished || course.isTemplate || courseOrgId !== orgId) return null;

    return course;
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 404) return null;

    throw error;
  }
}

/**
 * The public landing data of one published course of the org, for the course page on apps/sites. `course` is null
 * when the slug is not a published course of that org, so a course of another org never renders on this host.
 */
export async function getPublicSiteCourseService(query: TPublicSiteCourseQuery): Promise<TPublicSiteCoursePayload> {
  const organization = await resolvePublicOrganization(query);
  const course = await findPublishedOrgCourse(organization.id, query.slug);
  const base = {
    organizationId: organization.id,
    organizationName: organization.name,
    organizationAvatarUrl: organization.avatarUrl ?? null
  };

  if (!course) return { ...base, course: null };

  const tree = course.type === 'PUBLIC' ? await getPublicCourseTreeService(query.slug) : null;

  return { ...base, course: toPublicCourse(course, tree?.items[0]?.slug ?? null) };
}

/**
 * Whether the signed-in viewer belongs to the course (as a member of its group, or as an org admin). The result is
 * private to the viewer; an anonymous viewer is simply not enrolled.
 */
export async function getPublicSiteCourseEnrollmentService(
  query: TPublicSiteCourseEnrollmentQuery,
  viewerId: string | null
): Promise<TPublicSiteCourseEnrollment> {
  if (!viewerId) return { isSignedIn: false, isEnrolled: false };

  const course = await findPublishedOrgCourse(query.organizationId, query.slug);

  if (!course) throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);

  const isEnrolled = await isUserCourseMemberOrOrgAdmin(course.id, viewerId);

  return { isSignedIn: true, isEnrolled };
}
