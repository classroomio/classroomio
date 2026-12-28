import * as z from 'zod';
import { ZSlug } from '../shared/slug';
import { KB_BUILT_IN_TEMPLATE_IDS } from '../../constants/kb-page-templates/ids';

export const KB_PAGE_ORIGINS = ['organization', 'lesson_capture'] as const;
export const KB_PAGE_VISIBILITIES = ['private', 'team', 'public'] as const;
export const KB_PAGE_SHARE_VISIBILITIES = ['private', 'team'] as const;
export const KB_SPACE_VISIBILITIES = ['team', 'members', 'anyone'] as const;
export const KB_PAGE_STATUSES = ['draft', 'published'] as const;
export const KB_PAGE_VERIFICATION_DURATIONS = ['30d', '90d', '180d'] as const;
export const KB_PAGE_VERIFICATION_DAYS: Record<(typeof KB_PAGE_VERIFICATION_DURATIONS)[number], number> = {
  '30d': 30,
  '90d': 90,
  '180d': 180
};

export const ZKbPageVideoAnchor = z.object({
  assetId: z.string().uuid(),
  startSeconds: z.number().min(0),
  endSeconds: z.number().min(0).optional(),
  label: z.string().max(32).optional()
});

export const ZKbPageOrigin = z.enum(KB_PAGE_ORIGINS);
export const ZKbPageVisibility = z.enum(KB_PAGE_VISIBILITIES);
export const ZKbPageShareVisibility = z.enum(KB_PAGE_SHARE_VISIBILITIES);
export const ZKbPageListScope = z.enum(['mine', 'team', 'all']);
export const ZKbSpaceVisibility = z.enum(KB_SPACE_VISIBILITIES);
export const ZKbPageStatus = z.enum(KB_PAGE_STATUSES);

export const ZKbSpaceIdParam = z.object({
  spaceId: z.uuid()
});

export const ZCreateKbSpace = z.object({
  name: z.string().trim().min(1).max(120),
  icon: z.string().max(32).nullable().optional(),
  visibility: ZKbSpaceVisibility.default('team')
});

export const ZUpdateKbSpace = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    icon: z.string().max(32).nullable().optional(),
    visibility: ZKbSpaceVisibility.optional()
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Nothing to update'
  });

export const ZReorderKbSpaces = z.object({
  spaceIds: z.array(z.uuid()).min(1).max(200)
});

export const ZUpdateKbPageOwner = z.object({
  ownerId: z.uuid()
});

export const ZVerifyKbPage = z.object({
  duration: z.enum(KB_PAGE_VERIFICATION_DURATIONS)
});

export const ZListKbPagesQuery = z.object({
  organizationId: z.string().uuid(),
  origin: ZKbPageOrigin.optional(),
  courseId: z.string().uuid().optional(),
  lessonId: z.string().uuid().optional(),
  search: z.string().max(200).optional(),
  tagId: z.string().uuid().optional(),
  scope: ZKbPageListScope.default('mine'),
  isTemplate: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true'))
});

/**
 * Where a template lands: `targetKbPageId` fills that empty page in place, otherwise a new page is created in
 * `spaceId`, as a private page when `spaceId` is null, or in the default placement when it is omitted.
 */
const ZKbTemplateDestination = z.object({
  targetKbPageId: z.uuid().optional(),
  spaceId: z.uuid().nullable().optional(),
  keepTitle: z.boolean().optional()
});

function hasOneDestination(value: z.infer<typeof ZKbTemplateDestination>) {
  return !(value.targetKbPageId && value.spaceId !== undefined);
}

const TEMPLATE_DESTINATION_MESSAGE = 'Pass either targetKbPageId or spaceId, not both';

export const ZCreateKbPageFromTemplate = z
  .object({
    organizationId: z.string().uuid(),
    templateKbPageId: z.string().uuid()
  })
  .extend(ZKbTemplateDestination.shape)
  .refine(hasOneDestination, { message: TEMPLATE_DESTINATION_MESSAGE });

export const ZKbPageIdParam = z.object({
  kbPageId: z.string().uuid()
});

export const ZKbPageVersionIdParam = z.object({
  kbPageId: z.string().uuid(),
  versionId: z.coerce.number().int().positive()
});

export const ZKbPageVersionHistoryQuery = z.object({
  endRange: z.coerce.number().int().min(0).max(100).default(9)
});

export const ZCreateKbPage = z.object({
  organizationId: z.string().uuid(),
  title: z.string().min(1).max(500),
  content: z.string().default(''),
  origin: ZKbPageOrigin.default('organization'),
  courseId: z.string().uuid().optional(),
  lessonId: z.string().uuid().optional(),
  videoAnchors: z.array(ZKbPageVideoAnchor).optional(),
  parentId: z.string().uuid().nullable().optional(),
  spaceId: z.uuid().optional(),
  sortOrder: z.number().int().min(0).optional()
});

export const ZUpdateKbPage = z.object({
  title: z.string().min(1).max(500).optional(),
  content: z.string().optional(),
  videoAnchors: z.array(ZKbPageVideoAnchor).optional(),
  isPinned: z.boolean().optional(),
  parentId: z.string().uuid().nullable().optional(),
  spaceId: z.uuid().optional(),
  sortOrder: z.number().int().min(0).optional(),
  coverImageUrl: z.string().max(2048).nullable().optional(),
  icon: z.string().max(32).nullable().optional()
});

export const ZDuplicateKbPage = z.object({
  title: z.string().min(1).max(500)
});

export const ZKbPageShareGrant = z.object({
  profileId: z.string().uuid(),
  permission: z.enum(['read', 'write'])
});

export const ZReplaceKbPageShares = z.object({
  grants: z.array(ZKbPageShareGrant).max(100).default([])
});

export const ZCreateKbPageFromBuiltInTemplate = z
  .object({
    organizationId: z.string().uuid(),
    templateId: z.enum(KB_BUILT_IN_TEMPLATE_IDS)
  })
  .extend(ZKbTemplateDestination.shape)
  .refine(hasOneDestination, { message: TEMPLATE_DESTINATION_MESSAGE });

export const ZKbPageTagAssignment = z.object({
  tagIds: z.array(z.uuid()).max(100).default([])
});

export const ZUpdateKbPageVisibility = z
  .object({
    visibility: ZKbPageShareVisibility,
    spaceId: z.uuid().optional(),
    slug: ZSlug.optional()
  })
  .refine((value) => value.visibility === 'private' || Boolean(value.spaceId), {
    message: 'Pick a space',
    path: ['spaceId']
  });

export const ZConvertKbPageCourseLessonPart = z.union([
  z.object({ html: z.string() }),
  z.object({ blockId: z.uuid() }),
  z.object({ kbPageId: z.uuid() })
]);

export const ZConvertKbPageCourseLesson = z.object({
  title: z.string().min(1).max(500),
  parts: z.array(ZConvertKbPageCourseLessonPart).max(200)
});

export const ZConvertKbPageCourseSection = z.object({
  title: z.string().min(1).max(500),
  lessons: z.array(ZConvertKbPageCourseLesson).max(200)
});

export const ZConvertKbPageToCourse = z.object({
  courseTitle: z.string().min(1).max(500),
  sections: z.array(ZConvertKbPageCourseSection).max(50),
  unsectionedLessons: z.array(ZConvertKbPageCourseLesson).max(200)
});

export const ZPublicKbPageBySlugParam = z.object({
  kbPageSlug: ZSlug
});

export const ZPublicKbPageQuery = z.object({
  siteName: z.string().min(1).max(200)
});

export const ZPublicKbSearchQuery = ZPublicKbPageQuery.extend({
  q: z.string().trim().min(1).max(100)
});

export const ZPublicKbPageFeedback = z.object({
  visitorKey: z.uuid(),
  helpful: z.boolean()
});

export type TPublicKbPageFeedback = z.infer<typeof ZPublicKbPageFeedback>;

export const KB_ASK_QUESTION_MAX_LENGTH = 300;

export const ZKbAsk = z.object({
  question: z.string().trim().min(2).max(KB_ASK_QUESTION_MAX_LENGTH)
});

export type TListKbPagesQuery = z.infer<typeof ZListKbPagesQuery>;
export type TCreateKbPageFromTemplate = z.infer<typeof ZCreateKbPageFromTemplate>;
export type TCreateKbPage = z.infer<typeof ZCreateKbPage>;
export type TUpdateKbPage = z.infer<typeof ZUpdateKbPage>;
export type TDuplicateKbPage = z.infer<typeof ZDuplicateKbPage>;
export type TKbPageTagAssignment = z.infer<typeof ZKbPageTagAssignment>;
export type TReplaceKbPageShares = z.infer<typeof ZReplaceKbPageShares>;
export type TKbPageShareGrant = z.infer<typeof ZKbPageShareGrant>;
export type TCreateKbPageFromBuiltInTemplate = z.infer<typeof ZCreateKbPageFromBuiltInTemplate>;
export type TUpdateKbPageVisibility = z.infer<typeof ZUpdateKbPageVisibility>;
export type TConvertKbPageToCourse = z.infer<typeof ZConvertKbPageToCourse>;
export type TConvertKbPageCourseLesson = z.infer<typeof ZConvertKbPageCourseLesson>;
export type TConvertKbPageCourseLessonPart = z.infer<typeof ZConvertKbPageCourseLessonPart>;
export type TPublicKbPageBySlugParam = z.infer<typeof ZPublicKbPageBySlugParam>;
export type TPublicKbPageQuery = z.infer<typeof ZPublicKbPageQuery>;
export type TPublicKbSearchQuery = z.infer<typeof ZPublicKbSearchQuery>;
export type TKbAsk = z.infer<typeof ZKbAsk>;
export type TKbPageListScope = z.infer<typeof ZKbPageListScope>;
export type TKbPageShareVisibility = z.infer<typeof ZKbPageShareVisibility>;
export type TKbPageVideoAnchor = z.infer<typeof ZKbPageVideoAnchor>;
export type TKbPageOrigin = z.infer<typeof ZKbPageOrigin>;
export type TKbSpaceVisibility = z.infer<typeof ZKbSpaceVisibility>;
export type TKbPageStatus = z.infer<typeof ZKbPageStatus>;
export type TCreateKbSpace = z.infer<typeof ZCreateKbSpace>;
export type TUpdateKbSpace = z.infer<typeof ZUpdateKbSpace>;
export type TReorderKbSpaces = z.infer<typeof ZReorderKbSpaces>;
export type TUpdateKbPageOwner = z.infer<typeof ZUpdateKbPageOwner>;
export type TVerifyKbPage = z.infer<typeof ZVerifyKbPage>;
export type TKbPageVerificationDuration = (typeof KB_PAGE_VERIFICATION_DURATIONS)[number];
