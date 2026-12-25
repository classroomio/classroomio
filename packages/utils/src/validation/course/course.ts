import * as z from 'zod';

import { CERTIFICATE_TEMPLATE_IDS } from '@cio/certificates';

import { COURSE_PROGRESSION_MODES } from '../../functions/course-progression';
import { toFiniteNumber } from '../../functions/number';
import { ALLOWED_CONTENT_TYPES } from '../constants';
import { ZUuid } from '../shared/id';
import { ZHttpUrl } from '../shared/http-url';
import { ZCourseCalloutInput } from './callout';
import { ZCourseFormat, ZCourseType } from './course-type';
import { isTypeAllowedForFormat } from '../../constants/course-format';
import { ZLiveSessionReminderOffsets } from './live-session-reminder';
import { ZOrganizationCourseSort } from '../organization/organization';
import { ZHeroVideo, ZHeroVideoInput } from '../media/hero-video';

export const ZGetRecommendedCourses = z.object({
  limit: z.string().transform(Number).pipe(z.number().min(1).max(50)).optional(),
  page: z.string().transform(Number).pipe(z.number().min(1)).optional(),
  sort: ZOrganizationCourseSort.optional(),
  order: z.enum(['asc', 'desc']).optional()
});
export type TGetRecommendedCourses = z.infer<typeof ZGetRecommendedCourses>;

export const ZCourseClone = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  slug: z.string().min(1),
  organizationId: ZUuid
});
export type TCourseClone = z.infer<typeof ZCourseClone>;

export const ZCourseCloneParam = z.object({
  courseId: ZUuid
});
export type TCourseCloneParam = z.infer<typeof ZCourseCloneParam>;

export const ZCourseGetParam = z.object({
  courseId: ZUuid
});
export type TCourseGetParam = z.infer<typeof ZCourseGetParam>;

export const ZCourseGetQuery = z.object({
  slug: z.string().optional()
});
export type TCourseGetQuery = z.infer<typeof ZCourseGetQuery>;

export const ZCourseGetBySlugParam = z.object({
  slug: z.string().min(1)
});
export type TCourseGetBySlugParam = z.infer<typeof ZCourseGetBySlugParam>;

export const ZCourseEnrollParam = z.object({
  courseId: ZUuid
});
export type TCourseEnrollParam = z.infer<typeof ZCourseEnrollParam>;

export const ZCourseEnrollBody = z.object({
  inviteToken: z.string().min(1).optional()
});
export type TCourseEnrollBody = z.infer<typeof ZCourseEnrollBody>;

export const ZCourseDownloadParam = z.object({
  courseId: ZUuid
});
export type TCourseDownloadParam = z.infer<typeof ZCourseDownloadParam>;

/**
 * Per-course certificate design. Stored on `course.certificate.design`.
 * Template ids are owned by `@cio/certificates`.
 */
export const ZCertificateSignatory = z.object({
  name: z.string().max(80).default(''),
  role: z.string().max(80).default(''),
  enabled: z.boolean().default(true),
  signatureUrl: ZHttpUrl.optional()
});
export type TCertificateSignatory = z.infer<typeof ZCertificateSignatory>;

export const ZCertificateTemplateId = z.enum(CERTIFICATE_TEMPLATE_IDS);
export type TCertificateTemplateId = z.infer<typeof ZCertificateTemplateId>;

export const ZVerifyAnchor = z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
export const ZVerifyPlacement = z.object({ anchor: ZVerifyAnchor });
export const ZVerifyPlacements = z
  .object({
    classique: ZVerifyPlacement.optional(),
    brutalist: ZVerifyPlacement.optional(),
    noir: ZVerifyPlacement.optional(),
    poster: ZVerifyPlacement.optional(),
    minimal: ZVerifyPlacement.optional()
  })
  .partial()
  .optional();

export const ZCertificateDesign = z.object({
  templateId: ZCertificateTemplateId,
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, { message: 'Accent must be a 6-digit hex color' }),
  subtitle: z.string().max(120).optional(),
  descriptionOverride: z.string().max(500).optional(),
  signatories: z.tuple([ZCertificateSignatory, ZCertificateSignatory]).optional(),
  idFormat: z.string().max(40).optional(),
  verifyPosition: ZVerifyAnchor.optional(),
  verifyPlacements: ZVerifyPlacements.optional()
});
export type TCertificateDesign = z.infer<typeof ZCertificateDesign>;

/**
 * Body for `POST /:courseId/download/certificate(/png)`.
 * The server reads design + course + org from the DB; the client only sends
 * the per-recipient fields it cannot infer.
 */
export const ZCertificateDownloadRequest = z.object({
  studentName: z.string().min(1).max(120),
  studentId: z.string().min(1).max(64).optional(),
  issuedAt: z.preprocess((value) => {
    if (typeof value !== 'string' || value.trim() === '') return undefined;

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return undefined;

    return parsed.toISOString();
  }, z.string().datetime().optional()),
  /** When true, skips the eligibility check (course owner previewing their own design). */
  previewMode: z.boolean().optional()
});
export type TCertificateDownloadRequest = z.infer<typeof ZCertificateDownloadRequest>;

export const ZCourseDownloadContent = z.object({
  courseTitle: z.string().min(1),
  orgName: z.string().min(1),
  orgTheme: z.string().min(1),
  lessons: z.array(
    z.object({
      lessonTitle: z.string().min(1),
      lessonNumber: z.string().min(1),
      lessonNote: z.string(),
      slideUrl: z.string().url().optional(),
      video: z.array(z.string().url()).optional()
    })
  )
});
export type TCourseDownloadContent = z.infer<typeof ZCourseDownloadContent>;

export const ZLessonDownloadContent = z.object({
  title: z.string().min(1),
  number: z.string().min(1),
  orgName: z.string().min(1),
  note: z.string(),
  slideUrl: z.string().url().optional(),
  video: z.array(z.string().url()).optional(),
  courseTitle: z.string().min(1)
});
export type TLessonDownloadContent = z.infer<typeof ZLessonDownloadContent>;

export const ZCoursePresignUrlUpload = z.object({
  fileName: z.string().min(1),
  fileType: z.enum(ALLOWED_CONTENT_TYPES),
  fileSize: z.number().int().min(0).optional()
});
export type TCoursePresignUrlUpload = z.infer<typeof ZCoursePresignUrlUpload>;

export const ZCourseDocumentPresignUrlUpload = z.object({
  fileName: z.string().min(1),
  fileType: z.string(),
  fileSize: z.number().int().min(0).optional(),
  acceptedTypes: z.array(z.string()).optional()
});
export type TCourseDocumentPresignUrlUpload = z.infer<typeof ZCourseDocumentPresignUrlUpload>;

export const ZCourseDownloadPresignedUrl = z.object({
  keys: z.array(z.string().min(1)).min(1)
});
export type TCourseDownloadPresignedUrl = z.infer<typeof ZCourseDownloadPresignedUrl>;

export const ZCourseContentUpdateItem = z.object({
  id: z.string().min(1),
  type: z.enum(['LESSON', 'EXERCISE', 'ACTIVITY']),
  isUnlocked: z.boolean().optional(),
  order: z.number().int().min(1).optional(),
  sectionId: z.string().nullable().optional()
});
export type TCourseContentUpdateItem = z.infer<typeof ZCourseContentUpdateItem>;

export const ZCourseContentUpdate = z.object({
  items: z.array(ZCourseContentUpdateItem).min(1)
});
export type TCourseContentUpdate = z.infer<typeof ZCourseContentUpdate>;

export const ZCourseContentReorderSection = z.object({
  id: z.string().min(1),
  order: z.number().int().min(1)
});
export type TCourseContentReorderSection = z.infer<typeof ZCourseContentReorderSection>;

export const ZCourseContentReorderItem = ZCourseContentUpdateItem.omit({
  isUnlocked: true
});
export type TCourseContentReorderItem = z.infer<typeof ZCourseContentReorderItem>;

export const ZCourseContentReorderBase = z.object({
  sections: z.array(ZCourseContentReorderSection).min(1).optional(),
  items: z.array(ZCourseContentReorderItem).min(1).optional()
});
export type TCourseContentReorderBase = z.infer<typeof ZCourseContentReorderBase>;

export const ZCourseContentReorder = ZCourseContentReorderBase.superRefine((data, ctx) => {
  if (!data.sections?.length && !data.items?.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['sections'],
      message: 'Provide sections or items to reorder'
    });
  }

  const sectionIds = new Set<string>();
  data.sections?.forEach((section, index) => {
    if (sectionIds.has(section.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sections', index, 'id'],
        message: 'Section IDs must be unique'
      });
    }

    sectionIds.add(section.id);
  });

  const itemKeys = new Set<string>();
  const itemsBySection = new Map<string, { orders: number[]; total: number; withOrder: number }>();
  data.items?.forEach((item, index) => {
    if (item.order === undefined && item.sectionId === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['items', index],
        message: 'Each item must provide order or sectionId'
      });
    }

    if (item.sectionId !== undefined) {
      const sectionId = item.sectionId ?? '__unsectioned__';
      const entry = itemsBySection.get(sectionId) ?? { orders: [], total: 0, withOrder: 0 };
      entry.total += 1;
      if (item.order !== undefined) {
        entry.orders.push(item.order);
        entry.withOrder += 1;
      }
      itemsBySection.set(sectionId, entry);
    }

    const itemKey = `${item.type}:${item.id}`;
    if (itemKeys.has(itemKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['items', index, 'id'],
        message: 'Item IDs must be unique per content type'
      });
    }

    itemKeys.add(itemKey);
  });

  const rootOrders = [...(data.sections?.map((section) => section.order) ?? [])];
  for (const [sectionId, entry] of itemsBySection) {
    if (entry.withOrder !== entry.total) continue;

    if (sectionId === '__unsectioned__') {
      rootOrders.push(...entry.orders);
      continue;
    }

    if (new Set(entry.orders).size !== entry.orders.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items'], message: 'Sibling orders must be unique' });
    }
  }
  if (new Set(rootOrders).size !== rootOrders.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items'], message: 'Top-level orders must be unique' });
  }
});
export type TCourseContentReorder = z.infer<typeof ZCourseContentReorder>;

export const ZCourseContentDeleteItem = z.object({
  id: z.string().min(1),
  type: z.enum(['LESSON', 'EXERCISE', 'ACTIVITY'])
});
export type TCourseContentDeleteItem = z.infer<typeof ZCourseContentDeleteItem>;

export const ZCourseContentDelete = z
  .object({
    sectionId: z.string().min(1).optional(),
    items: z.array(ZCourseContentDeleteItem).min(1).optional()
  })
  .superRefine((data, ctx) => {
    if (Boolean(data.sectionId) === Boolean(data.items)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sectionId'],
        message: 'Provide either sectionId or items'
      });
    }

    const itemKeys = new Set<string>();
    data.items?.forEach((item, index) => {
      const itemKey = `${item.type}:${item.id}`;
      if (itemKeys.has(itemKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'id'],
          message: 'Item IDs must be unique per content type'
        });
      }

      itemKeys.add(itemKey);
    });
  });
export type TCourseContentDelete = z.infer<typeof ZCourseContentDelete>;

export const ZComplianceSettings = z.object({
  retakeIntervalMonths: z.number().int().min(1).max(120),
  gracePeriodDays: z.number().int().min(0).max(365).optional().default(0),
  reminderDaysBefore: z.array(z.number().int().min(1).max(365)).max(10).optional().default([30, 7, 1]),
  isMandatory: z.boolean().optional().default(true),
  framework: z.enum(['HIPAA', 'OSHA', 'SOX', 'GDPR', 'PCI_DSS', 'FERPA', 'ISO', 'CUSTOM']).nullable().optional(),
  maxRetakeAttempts: z.number().int().min(1).nullable().optional()
});
export type TComplianceSettings = z.infer<typeof ZComplianceSettings>;

export const ZCourseCreateBase = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  type: ZCourseType,
  format: ZCourseFormat.optional(),
  organizationId: ZUuid,
  compliance: ZComplianceSettings.optional(),
  enrollOnlyInLearningPath: z.boolean().optional()
});

export const ZCourseCreate = ZCourseCreateBase.refine(
  (data) => data.type !== 'COMPLIANCE' || data.compliance !== undefined,
  {
    message: 'Compliance settings are required for COMPLIANCE courses',
    path: ['compliance']
  }
).refine((data) => isTypeAllowedForFormat(data.format, data.type), {
  message: 'Single-activity courses must be Self-paced',
  path: ['type']
});
export type TCourseCreate = z.infer<typeof ZCourseCreate>;

export const ZCourseReward = z.object({
  show: z.boolean(),
  description: z.string().optional()
});

const METADATA_NULLABLE_STRING_KEYS = ['requirements', 'description', 'goals', 'videoUrl', 'paymentLink'] as const;

function preprocessCourseMetadata(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return value;
  }

  const metadata = { ...(value as Record<string, unknown>) };

  for (const key of METADATA_NULLABLE_STRING_KEYS) {
    if (metadata[key] === null) {
      metadata[key] = undefined;
    }
  }

  if (metadata.instructor && typeof metadata.instructor === 'object' && !Array.isArray(metadata.instructor)) {
    const instructor = { ...(metadata.instructor as Record<string, unknown>) };

    if (instructor.coursesNo === undefined && instructor.courseNo !== undefined) {
      instructor.coursesNo = instructor.courseNo;
    }

    delete instructor.courseNo;
    metadata.instructor = instructor;
  }

  if (metadata.discount === null || metadata.discount === '') {
    metadata.discount = undefined;
  } else if (typeof metadata.discount === 'string') {
    const parsedDiscount = toFiniteNumber(metadata.discount);
    if (parsedDiscount !== undefined) {
      metadata.discount = parsedDiscount;
    }
  }

  return metadata;
}

export const ZCourseInstructor = z.object({
  name: z.string(),
  role: z.string(),
  coursesNo: z.coerce.number().optional(),
  description: z.string(),
  imgUrl: z.string()
});

export const ZCourseCertificate = z.object({
  templateUrl: z.string()
});

export const ZCourseReview = z.object({
  id: z.number(),
  hide: z.boolean(),
  name: z.string(),
  avatar_url: z.string(),
  rating: z.number(),
  created_at: z.number(),
  description: z.string()
});

export const ZCourseLessonTabsOrder = z.array(
  z.object({
    id: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    name: z.string()
  })
);

const ZCourseMetadataFields = z.object({
  requirements: z.string().optional(),
  description: z.string().optional(),
  goals: z.string().optional(),
  videoUrl: z.string().optional(),
  heroVideo: ZHeroVideo.nullable().optional(),
  showDiscount: z.boolean().optional(),
  discount: z.number().optional(),
  paymentEnabled: z.boolean().optional(),
  paymentLink: z.string().optional(),
  reward: ZCourseReward.optional(),
  instructor: ZCourseInstructor.optional(),
  certificate: ZCourseCertificate.optional(),
  reviews: z.array(ZCourseReview).optional(),
  skills: z.array(z.string().min(1).max(80)).max(60).optional(),
  tools: z.array(z.string().min(1).max(80)).max(60).optional(),
  lessonTabsOrder: ZCourseLessonTabsOrder.optional(),
  grading: z.boolean().optional(),
  lessonDownload: z.boolean().optional(),
  allowSelfEnrollment: z.boolean().optional(),
  /** @deprecated Read-only legacy key; use `allowSelfEnrollment`. */
  allowNewStudent: z.boolean().optional(),
  allowMarkdownExport: z.boolean().optional(),
  welcomeEmailMessage: z.string().max(20000).nullish(),
  sessionTimezone: z.string().max(64).nullish(),
  liveSessionReminderOffsetsMinutes: ZLiveSessionReminderOffsets.optional(),
  sectionDisplay: z.record(z.string(), z.boolean()).optional(),
  isContentGroupingEnabled: z.boolean().optional(),
  progressionMode: z.enum(COURSE_PROGRESSION_MODES).optional(),
  commentsEnabled: z.boolean().optional()
});

// Course metadata schema matching the database structure
export const ZCourseMetadata = z.preprocess(preprocessCourseMetadata, ZCourseMetadataFields);
export type TCourseMetadata = z.infer<typeof ZCourseMetadata>;

export const ZCourseLandingPageMetadataUpdateFields = ZCourseMetadataFields.extend({
  reward: ZCourseReward.partial().optional(),
  instructor: ZCourseInstructor.partial().optional(),
  certificate: ZCourseCertificate.partial().optional()
});

export const ZCourseLandingPageMetadataUpdate = z.preprocess(
  preprocessCourseMetadata,
  ZCourseLandingPageMetadataUpdateFields
);
export type TCourseLandingPageMetadataUpdate = z.infer<typeof ZCourseLandingPageMetadataUpdate>;

export const ZCertificateDocument = z
  .object({
    templateSourceId: z.string().trim().min(1).optional(),
    templateName: z.string().trim().min(1).optional(),
    templateId: z.string().trim().min(1).optional(),
    rendererTemplateId: z.string().trim().min(1).optional(),
    accentColor: z.string().trim().min(1),
    title: z.string().trim().min(1),
    subtitle: z.string().trim().min(1),
    descriptionOverride: z.string().trim().optional(),
    idFormat: z.string().trim().min(1),
    signatories: z.array(
      z.object({
        id: z.string().trim().min(1).optional(),
        name: z.string().trim().min(1),
        role: z.string().trim().min(1),
        enabled: z.boolean(),
        signatureUrl: z.string().trim().optional()
      })
    ),
    elements: z.record(z.string(), z.unknown()).optional(),
    border: z.record(z.string(), z.unknown()).optional(),
    typography: z.record(z.string(), z.unknown()).optional(),
    background: z.record(z.string(), z.unknown()).optional(),
    badge: z.record(z.string(), z.unknown()).optional(),
    qrCode: z.record(z.string(), z.unknown()).optional(),
    copy: z.record(z.string(), z.unknown()).optional()
  })
  .passthrough();
export type TCertificateDocument = z.infer<typeof ZCertificateDocument>;

export const ZCertificatePresentationPreset = z.object({
  kind: z.literal('preset'),
  presetId: z.enum(['classique', 'brutalist', 'noir', 'poster', 'minimal']),
  overrides: ZCertificateDesign.partial().optional()
});

export const ZCertificatePresentationDocument = z.object({
  kind: z.literal('document'),
  schema: z.literal('classroomio.certificate-document').default('classroomio.certificate-document'),
  source: z
    .object({
      kind: z.literal('plugin'),
      pluginId: z.string().trim().min(1),
      installationId: z.string().uuid(),
      pluginVersion: z.string().trim().min(1),
      templateSourceId: z.string().trim().min(1).optional(),
      templateName: z.string().trim().min(1).optional()
    })
    .optional(),
  document: ZCertificateDocument
});

export const ZCertificatePresentation = z.discriminatedUnion('kind', [
  ZCertificatePresentationPreset,
  ZCertificatePresentationDocument
]);
export type TCertificatePresentation = z.infer<typeof ZCertificatePresentation>;

export const ZCourseCertificateCustomDesign = ZCertificateDocument;
export type TCourseCertificateCustomDesign = TCertificateDocument;
export const ZCertificateStudioDesign = ZCertificateDocument;
export type TCertificateStudioDesign = TCertificateDocument;

export const ZCertificationSettings = z.object({
  isDownloadable: z.boolean().optional(),
  /** Legacy theme id (one of the 6 original themes). Kept for read compatibility; new courses use `design.templateId`. */
  theme: z.string().optional(),
  /** Atelier-era certificate design (template, accent, signatories, subtitle, etc.). */
  design: ZCertificateDesign.optional(),
  customDocument: ZCertificateDocument.nullable().optional(),
  presentation: ZCertificatePresentation.nullable().optional(),
  studioDesign: ZCertificateDocument.nullable().optional(),
  /** ISO 8601 datetime string or null to clear */
  deadline: z.union([z.string().min(1), z.null()]).optional(),
  emailMessage: z.string().max(5000).nullable().optional(),
  /** Validity for standard courses: null = never expires, number = months after issue */
  expiresAfterMonths: z.number().int().min(1).max(120).nullable().optional()
});
export type TCertificationSettings = z.infer<typeof ZCertificationSettings>;

export const ZPaymentLink = z.url({ protocol: /^https?$/ });

type TPaidCoursePayload = {
  cost?: number | null;
  metadata?: { paymentEnabled?: boolean; paymentLink?: string | null } | null;
};

export type TPaidCourseIssue = {
  message: string;
  path: ('cost' | 'metadata' | 'paymentLink')[];
};

/**
 * Whether a course is paid. An explicit `paymentEnabled` flag wins; otherwise
 * a course is paid once it has a positive cost. Kept as a single shared helper
 * so the dashboard/API/widget all compute "is paid" the same way.
 */
export function isCoursePaid(cost: number | null | undefined, metadata: TPaidCoursePayload['metadata']): boolean {
  const paidFlag = metadata?.paymentEnabled;
  return typeof paidFlag === 'boolean' ? paidFlag : typeof cost === 'number' && cost > 0;
}

/**
 * Validates the payment state of a single course, so callers can check the
 * final merged state (persisted course + pending update) and not just a
 * partial request payload.
 */
export function validatePaidCourseState(
  cost: number | null | undefined,
  metadata: TPaidCoursePayload['metadata']
): TPaidCourseIssue[] {
  const issues: TPaidCourseIssue[] = [];

  if (!isCoursePaid(cost, metadata)) return issues;

  const paymentLink = typeof metadata?.paymentLink === 'string' ? metadata.paymentLink.trim() : '';
  if (!paymentLink) {
    issues.push({
      message: 'A payment link is required for paid courses',
      path: ['metadata', 'paymentLink']
    });
  } else if (!ZPaymentLink.safeParse(paymentLink).success) {
    issues.push({
      message: 'Payment link must be a valid http(s) URL',
      path: ['metadata', 'paymentLink']
    });
  }

  if (cost === undefined || cost === null || cost <= 0) {
    issues.push({
      message: 'Paid courses must have a cost greater than 0',
      path: ['cost']
    });
  }

  return issues;
}

export function superRefinePaidCourse(data: TPaidCoursePayload, ctx: z.RefinementCtx) {
  for (const issue of validatePaidCourseState(data.cost, data.metadata)) {
    ctx.addIssue({
      code: 'custom',
      message: issue.message,
      path: issue.path
    });
  }
}

export const ZCourseUpdateBase = z.object({
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  type: ZCourseType.optional(),
  format: z.enum(['standard']).optional(),
  bannerImage: z.string().optional(),
  logo: z.string().optional(),
  slug: z.string().optional(),
  isPublished: z.boolean().optional(),
  isPrivate: z.boolean().optional(),
  orgOnly: z.boolean().optional(),
  overview: z.string().optional(),
  metadata: ZCourseMetadata.optional(),
  cost: z.number().int().min(0).optional(),
  currency: z.enum(['NGN', 'USD']).optional(),
  certificate: ZCertificationSettings.optional(),
  tagIds: z.array(z.uuid()).max(100).optional(),
  compliance: ZComplianceSettings.optional(),
  callout: ZCourseCalloutInput.optional(),
  enrollOnlyInLearningPath: z.boolean().optional()
});

export const ZCourseUpdate = ZCourseUpdateBase.refine(
  (data) => data.type !== 'COMPLIANCE' || data.compliance !== undefined,
  {
    message: 'Compliance settings are required when changing a course to COMPLIANCE',
    path: ['compliance']
  }
).superRefine(superRefinePaidCourse);
export type TCourseUpdate = z.infer<typeof ZCourseUpdate>;

export const ZCourseUpdateParam = z.object({
  courseId: ZUuid
});
export type TCourseUpdateParam = z.infer<typeof ZCourseUpdateParam>;

export const ZCourseLandingPageUpdate = z.object({
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  overview: z.string().optional(),
  cost: z.number().int().min(0).optional(),
  currency: z.enum(['NGN', 'USD']).optional(),
  imageUrl: z.url().optional(),
  generateImage: z.boolean().optional(),
  imageQuery: z.string().min(1).max(120).optional(),
  heroVideo: ZHeroVideoInput.optional().describe(
    'Hero video: { "url": "https://..." } for a video link, { "assetId": "<uuid>" } for a media library video, or null to remove it'
  ),
  metadata: ZCourseLandingPageMetadataUpdate.optional()
});
export type TCourseLandingPageUpdate = z.infer<typeof ZCourseLandingPageUpdate>;

export const ZCourseLandingPageUpdateValidated = ZCourseLandingPageUpdate.superRefine(superRefinePaidCourse);

export const ZCourseDeleteParam = z.object({
  courseId: ZUuid
});
export type TCourseDeleteParam = z.infer<typeof ZCourseDeleteParam>;

export const ZCourseProgressParam = z.object({
  courseId: ZUuid
});
export type TCourseProgressParam = z.infer<typeof ZCourseProgressParam>;

export const ZCourseProgressQuery = z.object({
  profileId: z.string().uuid()
});
export type TCourseProgressQuery = z.infer<typeof ZCourseProgressQuery>;

export const ZCourseUserAnalyticsParam = z.object({
  courseId: ZUuid,
  userId: z.string().uuid()
});
export type TCourseUserAnalyticsParam = z.infer<typeof ZCourseUserAnalyticsParam>;

export const ZCourseUserAnalyticsQuery = z.object({
  includeProgressImpact: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((value) => value === 'true')
});
export type TCourseUserAnalyticsQuery = z.infer<typeof ZCourseUserAnalyticsQuery>;

/**
 * Query for the "add courses" pickers (cohort and learning path). The server
 * pages, searches and excludes ineligible courses, so a page holds only
 * courses the matching add call will accept.
 */
export const ZAddableCoursesQuery = z.object({
  search: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});
export type TAddableCoursesQuery = z.infer<typeof ZAddableCoursesQuery>;

/** Share scope of a course template: its own organization, or every organization in the account. */
export const ZTemplateShareScope = z.enum(['ORGANIZATION', 'ACCOUNT']);
export type TTemplateShareScope = z.infer<typeof ZTemplateShareScope>;

export const ZSetCourseTemplateSharing = z.object({
  scope: ZTemplateShareScope
});
export type TSetCourseTemplateSharing = z.infer<typeof ZSetCourseTemplateSharing>;
