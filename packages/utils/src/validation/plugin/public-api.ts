import * as z from 'zod';

export const ZPluginApiResourceRef = z
  .object({
    type: z.enum(['lesson', 'course', 'certificate', 'organization', 'submission', 'cohort']),
    id: z.string().uuid()
  })
  .strict();
export type TPluginApiResourceRef = z.infer<typeof ZPluginApiResourceRef>;

export const ZPluginApiAuthContext = z
  .object({
    pluginId: z.string().min(1),
    versionId: z.string().uuid(),
    installationId: z.string().uuid(),
    organizationId: z.string().uuid(),
    actorId: z.string().uuid(),
    organizationRole: z.enum(['admin', 'tutor', 'student']),
    contributionTarget: z.string().min(1),
    resource: ZPluginApiResourceRef.nullable(),
    scopes: z.array(z.string().min(1))
  })
  .strict();
export type TPluginApiAuthContext = z.infer<typeof ZPluginApiAuthContext>;

export const ZPluginApiCursor = z.string().min(1).max(2048);

export const ZPluginApiOrganizationProfile = z
  .object({
    id: z.string().uuid(),
    name: z.string().min(1),
    avatarUrl: z.string().min(1).nullable(),
    locale: z.string().min(2).max(16)
  })
  .strict();
export type TPluginApiOrganizationProfile = z.infer<typeof ZPluginApiOrganizationProfile>;

export const ZPluginApiOrganizationProfileSuccess = z
  .object({
    success: z.literal(true),
    data: ZPluginApiOrganizationProfile
  })
  .strict();
export type TPluginApiOrganizationProfileSuccess = z.infer<typeof ZPluginApiOrganizationProfileSuccess>;

export const ZPluginApiIdentityProfile = z
  .object({
    id: z.string().uuid(),
    displayName: z.string().min(1),
    avatarUrl: z.string().min(1).nullable(),
    locale: z.string().min(2).max(16),
    role: z.enum(['admin', 'tutor', 'student'])
  })
  .strict();
export type TPluginApiIdentityProfile = z.infer<typeof ZPluginApiIdentityProfile>;

export const ZPluginApiIdentityProfileSuccess = z
  .object({
    success: z.literal(true),
    data: ZPluginApiIdentityProfile
  })
  .strict();
export type TPluginApiIdentityProfileSuccess = z.infer<typeof ZPluginApiIdentityProfileSuccess>;

export const ZPluginApiCursorPage = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z
    .object({
      items: z.array(itemSchema),
      nextCursor: z.string().nullable()
    })
    .strict();

export const ZPluginApiCourseMetadata = z
  .object({
    id: z.string().uuid(),
    title: z.string().min(1),
    slug: z.string().nullable(),
    description: z.string().nullable(),
    imageUrl: z.string().nullable(),
    type: z.string().nullable(),
    status: z.string().min(1),
    visibility: z.enum(['public', 'private']),
    published: z.boolean(),
    publishedAt: z.string().datetime({ offset: true }).nullable(),
    sessionTimezone: z.string().nullable(),
    certificateDeadline: z.string().datetime({ offset: true }).nullable(),
    instructor: z
      .object({
        name: z.string().min(1),
        avatarUrl: z.string().nullable()
      })
      .strict()
      .nullable(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true })
  })
  .strict();
export type TPluginApiCourseMetadata = z.infer<typeof ZPluginApiCourseMetadata>;

export const ZPluginApiCourseListResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCursorPage(ZPluginApiCourseMetadata)
  })
  .strict();
export type TPluginApiCourseListResponse = z.infer<typeof ZPluginApiCourseListResponse>;

export const ZPluginApiCourseGetResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCourseMetadata
  })
  .strict();
export type TPluginApiCourseGetResponse = z.infer<typeof ZPluginApiCourseGetResponse>;

export const ZPluginApiLessonMetadata = z
  .object({
    id: z.string().uuid(),
    courseId: z.string().uuid(),
    title: z.string().min(1),
    type: z.string().min(1),
    order: z.number().int(),
    published: z.boolean(),
    wordCount: z.number().int().nonnegative(),
    estimatedMinutes: z.number().int().positive(),
    lessonAt: z.string().datetime({ offset: true }).nullable(),
    callUrl: z.string().nullable(),
    recordingUrl: z.string().nullable(),
    sessionDurationMinutes: z.number().int().positive().nullable(),
    instructor: z
      .object({
        id: z.string().uuid(),
        name: z.string().min(1),
        avatarUrl: z.string().nullable()
      })
      .strict()
      .nullable(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true })
  })
  .strict();
export type TPluginApiLessonMetadata = z.infer<typeof ZPluginApiLessonMetadata>;

export const ZPluginApiLessonListResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCursorPage(ZPluginApiLessonMetadata)
  })
  .strict();
export type TPluginApiLessonListResponse = z.infer<typeof ZPluginApiLessonListResponse>;

export const ZPluginApiLessonGetResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiLessonMetadata
  })
  .strict();
export type TPluginApiLessonGetResponse = z.infer<typeof ZPluginApiLessonGetResponse>;

export const ZPluginApiCourseSectionLessonRef = z
  .object({
    id: z.string().uuid(),
    title: z.string().min(1),
    order: z.number().int(),
    type: z.string().min(1)
  })
  .strict();
export type TPluginApiCourseSectionLessonRef = z.infer<typeof ZPluginApiCourseSectionLessonRef>;

export const ZPluginApiCourseSection = z
  .object({
    id: z.string().uuid(),
    title: z.string().min(1),
    order: z.number().int(),
    lessons: z.array(ZPluginApiCourseSectionLessonRef)
  })
  .strict();
export type TPluginApiCourseSection = z.infer<typeof ZPluginApiCourseSection>;

export const ZPluginApiCourseStructure = z
  .object({
    courseId: z.string().uuid(),
    sections: z.array(ZPluginApiCourseSection)
  })
  .strict();
export type TPluginApiCourseStructure = z.infer<typeof ZPluginApiCourseStructure>;

export const ZPluginApiCourseStructureResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCourseStructure
  })
  .strict();
export type TPluginApiCourseStructureResponse = z.infer<typeof ZPluginApiCourseStructureResponse>;

export const ZPluginApiLessonAttachment = z
  .object({
    name: z.string().min(1),
    url: z.string().min(1),
    type: z.string().min(1),
    size: z.number().int().nonnegative().optional()
  })
  .strict();
export type TPluginApiLessonAttachment = z.infer<typeof ZPluginApiLessonAttachment>;

export const ZPluginApiLessonContent = z
  .object({
    id: z.string().uuid(),
    courseId: z.string().uuid(),
    title: z.string().min(1),
    type: z.string().min(1),
    order: z.number().int(),
    content: z.string().nullable(),
    attachments: z.array(ZPluginApiLessonAttachment),
    wordCount: z.number().int().nonnegative(),
    estimatedMinutes: z.number().int().positive(),
    updatedAt: z.string().datetime({ offset: true })
  })
  .strict();
export type TPluginApiLessonContent = z.infer<typeof ZPluginApiLessonContent>;

export const ZPluginApiLessonContentResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiLessonContent
  })
  .strict();
export type TPluginApiLessonContentResponse = z.infer<typeof ZPluginApiLessonContentResponse>;

export const ZPluginApiCourseEnrollment = z
  .object({
    id: z.string().uuid(),
    courseId: z.string().uuid(),
    profileId: z.string().uuid(),
    displayName: z.string().min(1),
    avatarUrl: z.string().nullable(),
    role: z.enum(['admin', 'tutor', 'student']),
    status: z.enum(['active', 'completed']),
    enrolledAt: z.string().datetime({ offset: true }),
    completedAt: z.string().datetime({ offset: true }).nullable()
  })
  .strict();
export type TPluginApiCourseEnrollment = z.infer<typeof ZPluginApiCourseEnrollment>;

export const ZPluginApiEnrollmentListResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCursorPage(ZPluginApiCourseEnrollment)
  })
  .strict();
export type TPluginApiEnrollmentListResponse = z.infer<typeof ZPluginApiEnrollmentListResponse>;

export const ZPluginApiEnrollmentGetResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCourseEnrollment
  })
  .strict();
export type TPluginApiEnrollmentGetResponse = z.infer<typeof ZPluginApiEnrollmentGetResponse>;

export const ZPluginApiExerciseMetadata = z
  .object({
    id: z.string().uuid(),
    courseId: z.string().uuid(),
    lessonId: z.string().uuid().nullable(),
    title: z.string().min(1),
    description: z.string().nullable(),
    order: z.number().int(),
    allowMultipleAttempts: z.boolean(),
    completionPolicy: z.string().min(1),
    passThreshold: z.number().int().nullable(),
    questionCount: z.number().int().nonnegative(),
    totalPoints: z.number().nonnegative(),
    dueBy: z.string().datetime({ offset: true }).nullable(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true })
  })
  .strict();
export type TPluginApiExerciseMetadata = z.infer<typeof ZPluginApiExerciseMetadata>;

export const ZPluginApiExerciseListResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCursorPage(ZPluginApiExerciseMetadata)
  })
  .strict();
export type TPluginApiExerciseListResponse = z.infer<typeof ZPluginApiExerciseListResponse>;

export const ZPluginApiExerciseGetResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiExerciseMetadata
  })
  .strict();
export type TPluginApiExerciseGetResponse = z.infer<typeof ZPluginApiExerciseGetResponse>;

export const ZPluginApiIssuedCertificate = z
  .object({
    id: z.string().uuid(),
    courseId: z.string().uuid(),
    profileId: z.string().uuid(),
    cycleNumber: z.number().int(),
    issuedAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }),
    status: z.string().min(1),
    verificationUrl: z.string().url().nullable()
  })
  .strict();
export type TPluginApiIssuedCertificate = z.infer<typeof ZPluginApiIssuedCertificate>;

export const ZPluginApiIssuedCertificateListResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCursorPage(ZPluginApiIssuedCertificate)
  })
  .strict();
export type TPluginApiIssuedCertificateListResponse = z.infer<typeof ZPluginApiIssuedCertificateListResponse>;

export const ZPluginApiIssuedCertificateGetResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiIssuedCertificate
  })
  .strict();
export type TPluginApiIssuedCertificateGetResponse = z.infer<typeof ZPluginApiIssuedCertificateGetResponse>;

export const ZPluginApiListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20).optional(),
  cursor: ZPluginApiCursor.optional()
});
export type TPluginApiListQuery = z.infer<typeof ZPluginApiListQuery>;

export const ZPluginApiLessonListQuery = ZPluginApiListQuery.extend({
  courseId: z.string().uuid().optional()
});
export type TPluginApiLessonListQuery = z.infer<typeof ZPluginApiLessonListQuery>;

export const ZPluginApiLessonProgress = z
  .object({
    isComplete: z.boolean()
  })
  .strict();
export type TPluginApiLessonProgress = z.infer<typeof ZPluginApiLessonProgress>;

export const ZPluginApiLessonProgressUpdate = z
  .object({
    isComplete: z.boolean()
  })
  .strict();
export type TPluginApiLessonProgressUpdate = z.infer<typeof ZPluginApiLessonProgressUpdate>;

export const ZPluginApiLessonProgressResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiLessonProgress
  })
  .strict();
export type TPluginApiLessonProgressResponse = z.infer<typeof ZPluginApiLessonProgressResponse>;

export const ZPluginApiCourseProgress = z
  .object({
    courseId: z.string().uuid(),
    percentage: z.number().int().min(0).max(100),
    lessonsCompleted: z.number().int().nonnegative(),
    totalLessons: z.number().int().nonnegative(),
    isComplete: z.boolean(),
    certificateEarnedAt: z.string().datetime({ offset: true }).nullable()
  })
  .strict();
export type TPluginApiCourseProgress = z.infer<typeof ZPluginApiCourseProgress>;

export const ZPluginApiCourseProgressResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCourseProgress
  })
  .strict();
export type TPluginApiCourseProgressResponse = z.infer<typeof ZPluginApiCourseProgressResponse>;

export const ZPluginApiCertificateTemplate = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    style: z.string().min(1),
    description: z.string().min(1),
    accentColor: z.string().min(1),
    subtitle: z.string().min(1),
    version: z.number().int().positive().default(1),
    design: z.record(z.string(), z.unknown())
  })
  .strict();
export type TPluginApiCertificateTemplate = z.infer<typeof ZPluginApiCertificateTemplate>;

export const ZPluginApiCertificateTemplateListResponse = z
  .object({
    success: z.literal(true),
    data: z.array(ZPluginApiCertificateTemplate)
  })
  .strict();
export type TPluginApiCertificateTemplateListResponse = z.infer<typeof ZPluginApiCertificateTemplateListResponse>;

export const ZPluginApiAppliedCertificateTemplate = z
  .object({
    courseId: z.string().uuid(),
    isDownloadable: z.boolean(),
    design: z.record(z.string(), z.unknown()).nullable(),
    sourceTemplate: z
      .object({
        pluginId: z.string().min(1),
        externalTemplateId: z.string().min(1),
        version: z.number().int(),
        name: z.string().min(1),
        appliedAt: z.string().datetime({ offset: true })
      })
      .nullable()
  })
  .strict();
export type TPluginApiAppliedCertificateTemplate = z.infer<typeof ZPluginApiAppliedCertificateTemplate>;

export const ZPluginApiAppliedCertificateTemplateResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiAppliedCertificateTemplate
  })
  .strict();
export type TPluginApiAppliedCertificateTemplateResponse = z.infer<typeof ZPluginApiAppliedCertificateTemplateResponse>;

export const ZPluginApiApplyCertificateTemplate = z
  .object({
    externalTemplateId: z.string().min(1),
    externalTemplateVersion: z.number().int().positive(),
    name: z.string().min(1),
    design: z.record(z.string(), z.unknown())
  })
  .strict();
export type TPluginApiApplyCertificateTemplate = z.infer<typeof ZPluginApiApplyCertificateTemplate>;

export const ZPluginApiApplyCertificateTemplateResult = z
  .object({
    courseId: z.string().uuid(),
    appliedAt: z.string().datetime({ offset: true }),
    templateVersion: z.number().int(),
    design: z.record(z.string(), z.unknown())
  })
  .strict();
export type TPluginApiApplyCertificateTemplateResult = z.infer<typeof ZPluginApiApplyCertificateTemplateResult>;

export const ZPluginApiApplyCertificateTemplateResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiApplyCertificateTemplateResult
  })
  .strict();
export type TPluginApiApplyCertificateTemplateResponse = z.infer<typeof ZPluginApiApplyCertificateTemplateResponse>;

export const ZPluginApiStorageScope = z.enum(['organization', 'user', 'owner']);
export type TPluginApiStorageScope = z.infer<typeof ZPluginApiStorageScope>;

export const ZPluginApiStorageRecord = z
  .object({
    namespace: z.string().min(1).max(128),
    key: z.string().min(1).max(255),
    value: z.unknown(),
    scope: z.enum(['organization', 'user']),
    updatedAt: z.string().datetime({ offset: true }).optional()
  })
  .strict();
export type TPluginApiStorageRecord = z.infer<typeof ZPluginApiStorageRecord>;

export const ZPluginApiStorageRecordResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiStorageRecord
  })
  .strict();
export type TPluginApiStorageRecordResponse = z.infer<typeof ZPluginApiStorageRecordResponse>;

export const ZPluginApiStorageListResponse = z
  .object({
    success: z.literal(true),
    data: z
      .object({
        items: z.array(ZPluginApiStorageRecord)
      })
      .strict()
  })
  .strict();
export type TPluginApiStorageListResponse = z.infer<typeof ZPluginApiStorageListResponse>;

export const ZPluginApiStorageSet = z
  .object({
    value: z.unknown(),
    scope: z.enum(['organization', 'user', 'owner']).default('organization')
  })
  .strict();
export type TPluginApiStorageSet = z.infer<typeof ZPluginApiStorageSet>;

export const ZPluginApiStorageDeleteResponse = z
  .object({
    success: z.literal(true),
    data: z
      .object({
        deleted: z.boolean()
      })
      .strict()
  })
  .strict();
export type TPluginApiStorageDeleteResponse = z.infer<typeof ZPluginApiStorageDeleteResponse>;

export const ZPluginApiError = z
  .object({
    success: z.literal(false),
    error: z.string().min(1),
    code: z.string().min(1),
    field: z.string().min(1).optional()
  })
  .strict();
export type TPluginApiError = z.infer<typeof ZPluginApiError>;

export const ZPluginApiMemberRole = z.enum(['admin', 'tutor', 'student']);
export type TPluginApiMemberRole = z.infer<typeof ZPluginApiMemberRole>;

export const ZPluginApiOrganizationMember = z
  .object({
    id: z.string().uuid(),
    profileId: z.string().uuid(),
    displayName: z.string().min(1),
    avatarUrl: z.string().nullable(),
    role: ZPluginApiMemberRole,
    status: z.literal('ACTIVE'),
    lastActiveAt: z.string().datetime({ offset: true }).nullable(),
    joinedAt: z.string().datetime({ offset: true })
  })
  .strict();
export type TPluginApiOrganizationMember = z.infer<typeof ZPluginApiOrganizationMember>;

export const ZPluginApiOrganizationMemberListResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCursorPage(ZPluginApiOrganizationMember)
  })
  .strict();
export type TPluginApiOrganizationMemberListResponse = z.infer<typeof ZPluginApiOrganizationMemberListResponse>;

export const ZPluginApiSubmission = z
  .object({
    id: z.string().uuid(),
    courseId: z.string().uuid(),
    exerciseId: z.string().uuid(),
    profileId: z.string().uuid(),
    gradingState: z.string().min(1),
    overallStatus: z.string().min(1),
    total: z.number(),
    feedback: z.string().nullable(),
    submittedAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true })
  })
  .strict();
export type TPluginApiSubmission = z.infer<typeof ZPluginApiSubmission>;

export const ZPluginApiSubmissionListResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCursorPage(ZPluginApiSubmission)
  })
  .strict();
export type TPluginApiSubmissionListResponse = z.infer<typeof ZPluginApiSubmissionListResponse>;

export const ZPluginApiSubmissionGetResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiSubmission
  })
  .strict();
export type TPluginApiSubmissionGetResponse = z.infer<typeof ZPluginApiSubmissionGetResponse>;

export const ZPluginApiQuestionScore = z
  .object({
    questionId: z.string().uuid(),
    points: z.number(),
    maxPoints: z.number()
  })
  .strict();
export type TPluginApiQuestionScore = z.infer<typeof ZPluginApiQuestionScore>;

export const ZPluginApiGrade = z
  .object({
    submissionId: z.string().uuid(),
    courseId: z.string().uuid(),
    exerciseId: z.string().uuid(),
    profileId: z.string().uuid(),
    total: z.number(),
    maxPoints: z.number(),
    gradingState: z.string().min(1),
    overallStatus: z.string().min(1),
    gradedAt: z.string().datetime({ offset: true }).nullable(),
    questionScores: z.array(ZPluginApiQuestionScore)
  })
  .strict();
export type TPluginApiGrade = z.infer<typeof ZPluginApiGrade>;

export const ZPluginApiGradeListResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCursorPage(ZPluginApiGrade)
  })
  .strict();
export type TPluginApiGradeListResponse = z.infer<typeof ZPluginApiGradeListResponse>;

export const ZPluginApiGradeGetResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiGrade
  })
  .strict();
export type TPluginApiGradeGetResponse = z.infer<typeof ZPluginApiGradeGetResponse>;

export const ZPluginApiCohortMetadata = z
  .object({
    id: z.string().uuid(),
    name: z.string().min(1),
    description: z.string().nullable(),
    coverImage: z.string().nullable(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
    courseCount: z.number().int().nonnegative(),
    memberCount: z.number().int().nonnegative(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true })
  })
  .strict();
export type TPluginApiCohortMetadata = z.infer<typeof ZPluginApiCohortMetadata>;

export const ZPluginApiCohortMetadataListResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCursorPage(ZPluginApiCohortMetadata)
  })
  .strict();
export type TPluginApiCohortMetadataListResponse = z.infer<typeof ZPluginApiCohortMetadataListResponse>;

export const ZPluginApiCohortMetadataGetResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCohortMetadata
  })
  .strict();
export type TPluginApiCohortMetadataGetResponse = z.infer<typeof ZPluginApiCohortMetadataGetResponse>;

export const ZPluginApiCohortMembership = z
  .object({
    id: z.string().uuid(),
    cohortId: z.string().uuid(),
    profileId: z.string().uuid(),
    displayName: z.string().min(1),
    avatarUrl: z.string().nullable(),
    role: ZPluginApiMemberRole,
    joinedAt: z.string().datetime({ offset: true })
  })
  .strict();
export type TPluginApiCohortMembership = z.infer<typeof ZPluginApiCohortMembership>;

export const ZPluginApiCohortMembershipListResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiCursorPage(ZPluginApiCohortMembership)
  })
  .strict();
export type TPluginApiCohortMembershipListResponse = z.infer<typeof ZPluginApiCohortMembershipListResponse>;

export const ZPluginApiAnalyticsSummary = z
  .object({
    organizationId: z.string().uuid(),
    courseId: z.string().uuid().nullable(),
    totalCourses: z.number().int().nonnegative(),
    publishedCourses: z.number().int().nonnegative(),
    totalLearners: z.number().int().nonnegative(),
    totalEnrollments: z.number().int().nonnegative(),
    completedEnrollments: z.number().int().nonnegative(),
    totalSubmissions: z.number().int().nonnegative(),
    gradedSubmissions: z.number().int().nonnegative(),
    totalCertificates: z.number().int().nonnegative()
  })
  .strict();
export type TPluginApiAnalyticsSummary = z.infer<typeof ZPluginApiAnalyticsSummary>;

export const ZPluginApiAnalyticsSummaryResponse = z
  .object({
    success: z.literal(true),
    data: ZPluginApiAnalyticsSummary
  })
  .strict();
export type TPluginApiAnalyticsSummaryResponse = z.infer<typeof ZPluginApiAnalyticsSummaryResponse>;
