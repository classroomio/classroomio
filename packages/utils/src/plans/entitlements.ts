import { PLAN } from './constants';

export const PLAN_FEATURE = {
  CUSTOM_DOMAIN: 'customDomain',
  REMOVE_BRANDING: 'removeBranding',
  CUSTOM_BRANDING: 'customBranding',
  CERTIFICATES: 'certificates',
  VIDEO_UPLOAD: 'videoUpload',
  PUBLIC_API: 'publicApi',
  BASIC_AUTH_SETTINGS: 'basicAuthSettings',
  WIDGET_CUSTOMIZATION: 'widgetCustomization',
  CUSTOM_STUDENT_EMAILS: 'customStudentEmails',
  ADVANCED_ANALYTICS: 'advancedAnalytics',
  PREMIUM_QUESTION_TYPES: 'premiumQuestionTypes',
  CONTENT_DOWNLOAD: 'contentDownload',
  PAID_LANDING_THEMES: 'paidLandingThemes',
  PAID_AI_MODELS: 'paidAiModels',
  AI_DOCUMENT_UPLOAD: 'aiDocumentUpload',
  YOUTUBE_CAPTIONS: 'youtubeCaptions',
  SSO: 'sso',
  AUDIT_LOGS: 'auditLogs',
  SCIM: 'scim',
  LEARNING_PATHS: 'learningPaths',
  VERIFIABLE_CERTIFICATES: 'verifiableCertificates',
  ORG_ENROLLMENT: 'orgEnrollment',
  ADVANCED_CERTIFICATION: 'advancedCertification',
  HIGHER_API_LIMITS: 'higherApiLimits',
  CRM_INTEGRATION: 'crmIntegration',
  SANDBOX: 'sandbox',
  SCORM: 'scorm',
  VIDEO_THUMBNAIL_REGENERATION: 'videoThumbnailRegeneration',
  CUSTOM_DATA_RESIDENCY: 'customDataResidency'
} as const;

export type PlanFeature = (typeof PLAN_FEATURE)[keyof typeof PLAN_FEATURE];

export type PlanRateLimitBucket = {
  readPerMinute: number;
  writePerMinute: number;
  publishPerMinute: number;
};

export type PlanApiEntitlements = {
  enabled: boolean;
  maxActiveKeys: number;
  rateLimits: {
    perKey: PlanRateLimitBucket;
    perOrg: PlanRateLimitBucket;
  };
};

export type PlanEntitlements = {
  students: number;
  teamMembers: number;
  academies: number;
  templates: number;
  courses: number;
  aiTokens: number;
  /** Media library storage in bytes: uploaded videos and documents. External embeds such as YouTube do not count. */
  storageBytes: number;
  /** Transcription minutes included each month, shared by the account. Bought minutes come on top. */
  transcriptionMinutes: number;
  /**
   * New Video Maker videos in a calendar month (UTC), shared by the account. 0 leaves only the free videos of
   * `LESSON_VIDEO_TRIAL`, and Infinity leaves AI credits as the only limit.
   */
  lessonVideos: number;
  /**
   * Dig deeper answers in a calendar month (UTC), shared by the account's students. Questions a lesson does not
   * answer have their own limit of the same size. 0 leaves Dig deeper out of the plan.
   */
  lessonVideoAnswers: number;
  /** Dig deeper follow-up videos in a calendar month (UTC), shared by the account. */
  lessonVideoFollowUps: number;
  api: PlanApiEntitlements;
  features: Record<PlanFeature, boolean>;
};

const NO_FEATURES: Record<PlanFeature, boolean> = Object.fromEntries(
  Object.values(PLAN_FEATURE).map((feature) => [feature, false])
) as Record<PlanFeature, boolean>;

const ALL_FEATURES: Record<PlanFeature, boolean> = Object.fromEntries(
  Object.values(PLAN_FEATURE).map((feature) => [feature, true])
) as Record<PlanFeature, boolean>;

function features(overrides: Partial<Record<PlanFeature, boolean>>): Record<PlanFeature, boolean> {
  return { ...NO_FEATURES, ...overrides };
}

function flatRateLimits(requestsPerMinute: number): PlanApiEntitlements['rateLimits'] {
  const bucket: PlanRateLimitBucket = {
    readPerMinute: requestsPerMinute,
    writePerMinute: requestsPerMinute,
    publishPerMinute: requestsPerMinute
  };

  return { perKey: bucket, perOrg: bucket };
}

const BASIC_API_RATE_LIMITS: PlanApiEntitlements['rateLimits'] = {
  perKey: { readPerMinute: 30, writePerMinute: 10, publishPerMinute: 1 },
  perOrg: { readPerMinute: 60, writePerMinute: 20, publishPerMinute: 2 }
};

const EARLY_ADOPTER_API_RATE_LIMITS: PlanApiEntitlements['rateLimits'] = {
  perKey: { readPerMinute: 60, writePerMinute: 20, publishPerMinute: 3 },
  perOrg: { readPerMinute: 120, writePerMinute: 40, publishPerMinute: 5 }
};

export const GROWTH_API_REQUESTS_PER_MINUTE = 100;
export const SCALE_API_REQUESTS_PER_MINUTE = 1000;

const GROWTH_API_RATE_LIMITS = flatRateLimits(GROWTH_API_REQUESTS_PER_MINUTE);
const SCALE_API_RATE_LIMITS = flatRateLimits(SCALE_API_REQUESTS_PER_MINUTE);

const EARLY_ADOPTER_FEATURES = features({
  [PLAN_FEATURE.CUSTOM_DOMAIN]: true,
  [PLAN_FEATURE.REMOVE_BRANDING]: true,
  [PLAN_FEATURE.CUSTOM_BRANDING]: true,
  [PLAN_FEATURE.CERTIFICATES]: true,
  [PLAN_FEATURE.VIDEO_UPLOAD]: true,
  [PLAN_FEATURE.PUBLIC_API]: true,
  [PLAN_FEATURE.BASIC_AUTH_SETTINGS]: true,
  [PLAN_FEATURE.WIDGET_CUSTOMIZATION]: true,
  [PLAN_FEATURE.CUSTOM_STUDENT_EMAILS]: true,
  [PLAN_FEATURE.ADVANCED_ANALYTICS]: true,
  [PLAN_FEATURE.PREMIUM_QUESTION_TYPES]: true,
  [PLAN_FEATURE.CONTENT_DOWNLOAD]: true,
  [PLAN_FEATURE.PAID_LANDING_THEMES]: true,
  [PLAN_FEATURE.PAID_AI_MODELS]: true,
  [PLAN_FEATURE.AI_DOCUMENT_UPLOAD]: true,
  [PLAN_FEATURE.YOUTUBE_CAPTIONS]: true,
  [PLAN_FEATURE.LEARNING_PATHS]: true,
  [PLAN_FEATURE.VERIFIABLE_CERTIFICATES]: true,
  [PLAN_FEATURE.ORG_ENROLLMENT]: true,
  [PLAN_FEATURE.SCORM]: true
});

const STARTER_FEATURES = features({
  [PLAN_FEATURE.CUSTOM_BRANDING]: true,
  [PLAN_FEATURE.CERTIFICATES]: true,
  [PLAN_FEATURE.VIDEO_UPLOAD]: true,
  [PLAN_FEATURE.BASIC_AUTH_SETTINGS]: true,
  [PLAN_FEATURE.WIDGET_CUSTOMIZATION]: true,
  [PLAN_FEATURE.PREMIUM_QUESTION_TYPES]: true,
  [PLAN_FEATURE.CONTENT_DOWNLOAD]: true,
  [PLAN_FEATURE.PAID_LANDING_THEMES]: true,
  [PLAN_FEATURE.PAID_AI_MODELS]: true,
  [PLAN_FEATURE.AI_DOCUMENT_UPLOAD]: true,
  [PLAN_FEATURE.YOUTUBE_CAPTIONS]: true
});

const GROWTH_FEATURES = features({
  ...STARTER_FEATURES,
  [PLAN_FEATURE.CUSTOM_STUDENT_EMAILS]: true,
  [PLAN_FEATURE.SCORM]: true,
  [PLAN_FEATURE.VIDEO_THUMBNAIL_REGENERATION]: true,
  [PLAN_FEATURE.CUSTOM_DOMAIN]: true,
  [PLAN_FEATURE.REMOVE_BRANDING]: true,
  [PLAN_FEATURE.PUBLIC_API]: true,
  [PLAN_FEATURE.ADVANCED_ANALYTICS]: true,
  [PLAN_FEATURE.LEARNING_PATHS]: true,
  [PLAN_FEATURE.VERIFIABLE_CERTIFICATES]: true,
  [PLAN_FEATURE.ORG_ENROLLMENT]: true
});

const SCALE_FEATURES = features({
  ...GROWTH_FEATURES,
  [PLAN_FEATURE.ADVANCED_CERTIFICATION]: true,
  [PLAN_FEATURE.HIGHER_API_LIMITS]: true,
  [PLAN_FEATURE.CRM_INTEGRATION]: true,
  [PLAN_FEATURE.SANDBOX]: true
});

const GIGABYTE = 1024 ** 3;

/** What an account can try of Video Maker on a plan without it. */
export const LESSON_VIDEO_TRIAL = {
  /** Videos in total, not per month, for one account and for one person. */
  videos: 2,
  /** How often the video service may be asked for one, failures included, for one account and for one person. */
  tries: 6,
  /** The longest text a trial video is made from. A longer one is refused, not trimmed. */
  maxTextLength: 3_000,
  /** What the narration of one video may have. */
  maxNarrationCharacters: 800,
  /** What all later changes to one video may have voiced, together. */
  maxEditCharacters: 800
} as const;

export type LessonVideoTrial = typeof LESSON_VIDEO_TRIAL;

export const PLAN_ENTITLEMENTS: Record<string, PlanEntitlements> = {
  [PLAN.BASIC]: {
    students: 20,
    teamMembers: 1,
    academies: 1,
    templates: 1,
    courses: 5,
    aiTokens: 500_000,
    storageBytes: 0,
    transcriptionMinutes: 0,
    lessonVideos: 0,
    lessonVideoAnswers: 0,
    lessonVideoFollowUps: 0,
    api: {
      enabled: false,
      maxActiveKeys: 1,
      rateLimits: BASIC_API_RATE_LIMITS
    },
    features: NO_FEATURES
  },
  [PLAN.EARLY_ADOPTER]: {
    students: 10_000,
    teamMembers: Infinity,
    academies: 1,
    templates: 25,
    courses: Infinity,
    aiTokens: 3_000_000,
    storageBytes: 50 * GIGABYTE,
    transcriptionMinutes: 0,
    lessonVideos: 0,
    lessonVideoAnswers: 0,
    lessonVideoFollowUps: 0,
    api: {
      enabled: true,
      maxActiveKeys: 5,
      rateLimits: EARLY_ADOPTER_API_RATE_LIMITS
    },
    features: EARLY_ADOPTER_FEATURES
  },
  [PLAN.STARTER]: {
    students: 200,
    teamMembers: 2,
    academies: 1,
    templates: Infinity,
    courses: Infinity,
    aiTokens: 3_000_000,
    storageBytes: 100 * GIGABYTE,
    transcriptionMinutes: 60,
    lessonVideos: 0,
    lessonVideoAnswers: 0,
    lessonVideoFollowUps: 0,
    api: {
      enabled: false,
      maxActiveKeys: 0,
      rateLimits: EARLY_ADOPTER_API_RATE_LIMITS
    },
    features: STARTER_FEATURES
  },
  [PLAN.GROWTH]: {
    students: 1_000,
    teamMembers: 5,
    academies: 3,
    templates: Infinity,
    courses: Infinity,
    aiTokens: 5_000_000,
    storageBytes: 500 * GIGABYTE,
    transcriptionMinutes: 300,
    lessonVideos: Infinity,
    lessonVideoAnswers: 1_000,
    lessonVideoFollowUps: 100,
    api: {
      enabled: true,
      maxActiveKeys: 5,
      rateLimits: GROWTH_API_RATE_LIMITS
    },
    features: GROWTH_FEATURES
  },
  [PLAN.SCALE]: {
    students: 5_000,
    teamMembers: 15,
    academies: 5,
    templates: Infinity,
    courses: Infinity,
    aiTokens: 10_000_000,
    storageBytes: 2048 * GIGABYTE,
    transcriptionMinutes: 1_200,
    lessonVideos: Infinity,
    lessonVideoAnswers: 4_000,
    lessonVideoFollowUps: 500,
    api: {
      enabled: true,
      maxActiveKeys: 25,
      rateLimits: SCALE_API_RATE_LIMITS
    },
    features: SCALE_FEATURES
  },
  [PLAN.ENTERPRISE]: {
    students: Infinity,
    teamMembers: Infinity,
    academies: Infinity,
    templates: Infinity,
    courses: Infinity,
    aiTokens: 15_000_000,
    storageBytes: Infinity,
    transcriptionMinutes: Infinity,
    lessonVideos: Infinity,
    lessonVideoAnswers: 4_000,
    lessonVideoFollowUps: 500,
    api: {
      enabled: true,
      maxActiveKeys: 25,
      rateLimits: SCALE_API_RATE_LIMITS
    },
    features: ALL_FEATURES
  }
};

export function getPlanEntitlements(planName: string | null | undefined): PlanEntitlements {
  if (!planName) return PLAN_ENTITLEMENTS[PLAN.BASIC];

  return PLAN_ENTITLEMENTS[planName] ?? PLAN_ENTITLEMENTS[PLAN.BASIC];
}

export function hasPlanFeature(planName: string | null | undefined, feature: PlanFeature): boolean {
  return getPlanEntitlements(planName).features[feature];
}

export const PLAN_RANK: Record<string, number> = {
  [PLAN.BASIC]: 0,
  [PLAN.STARTER]: 1,
  [PLAN.EARLY_ADOPTER]: 1.5,
  [PLAN.GROWTH]: 2,
  [PLAN.SCALE]: 3,
  [PLAN.ENTERPRISE]: 4
};

export const PURCHASABLE_PLAN_NAMES = [PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE] as const;

export const OFFERED_PLAN_ORDER = [...PURCHASABLE_PLAN_NAMES, PLAN.ENTERPRISE];

export function isTopTierPlan(planName: string | null | undefined): boolean {
  return (PLAN_RANK[planName || PLAN.BASIC] ?? 0) >= PLAN_RANK[PLAN.SCALE];
}

/** The cheapest plan on offer that includes `feature`, or null when no offered plan does. */
export function getLowestPlanWithFeature(feature: PlanFeature): string | null {
  return OFFERED_PLAN_ORDER.find((planName) => hasPlanFeature(planName, feature)) ?? null;
}

const SELF_SERVE_UPGRADE_PATH: Record<string, string> = {
  [PLAN.BASIC]: PLAN.STARTER,
  [PLAN.STARTER]: PLAN.GROWTH,
  [PLAN.GROWTH]: PLAN.SCALE
};

/**
 * The next self-serve plan above `planName`, or null when there is none to buy:
 * Scale moves up through sales, and Enterprise and Early Adopter have no step above them.
 */
export function getNextUpgradePlan(planName: string | null | undefined): string | null {
  return SELF_SERVE_UPGRADE_PATH[planName || PLAN.BASIC] ?? null;
}

export function getStudentLimit(planName: string | null | undefined): number {
  return getPlanEntitlements(planName).students;
}

export function getTeamMemberLimit(planName: string | null | undefined): number {
  return getPlanEntitlements(planName).teamMembers;
}
