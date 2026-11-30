import * as z from 'zod';

import { SCORM_COMPLETION_MODULES, SCORM_COMPLETION_RULES, SCORM_MODULE_ORDERS } from '../../constants/activity';
import {
  ZPublicApiScormPackageAssetResponse,
  ZPublicApiScormPackageUnitResponse,
  ZPublicApiScormPackageVersionResponse,
  ZPublicApiScormPackageVersionStatResponse
} from './scorm-package-responses';

export const ZPublicApiCourseActivityResponse = z.object({
  id: z.string().uuid(),
  courseId: z.string().uuid(),
  sectionId: z.string().uuid().nullable(),
  kind: z.string().describe('scorm'),
  title: z.string(),
  instructions: z.string().nullable(),
  slug: z.string(),
  order: z.number().int(),
  isUnlocked: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const ZPublicApiCourseActivitySettingsResponse = z.object({
  completionRule: z.enum(SCORM_COMPLETION_RULES),
  minScorePercent: z.number().int().nullable().optional(),
  allowRetakes: z.boolean(),
  moduleOrder: z.enum(SCORM_MODULE_ORDERS),
  completionModules: z.enum(SCORM_COMPLETION_MODULES)
});

export const ZPublicApiCourseActivityPackageResponse = z.object({
  asset: ZPublicApiScormPackageAssetResponse,
  versions: z.array(ZPublicApiScormPackageVersionResponse),
  currentVersion: ZPublicApiScormPackageVersionResponse.nullable(),
  units: z.array(ZPublicApiScormPackageUnitResponse),
  versionStats: z.array(ZPublicApiScormPackageVersionStatResponse),
  attemptCounts: z.object({
    inProgress: z.number().int(),
    stale: z.number().int().describe('Open attempts pinned to an older version than the current one'),
    staleVersionNumber: z.number().int().nullable(),
    orphaned: z.number().int()
  })
});

export const ZPublicApiCourseActivityEditorResponse = z.object({
  available: z.boolean().describe('False when the activity kind has no editor on this server'),
  message: z.string().optional().describe('Why the editor is not available'),
  kind: z.literal('scorm').optional(),
  settings: ZPublicApiCourseActivitySettingsResponse.optional(),
  package: ZPublicApiCourseActivityPackageResponse.nullable()
    .optional()
    .describe('The attached package, or null when none is attached')
});

export const ZPublicApiCourseActivityDetailResponse = z.object({
  activity: ZPublicApiCourseActivityResponse,
  editor: ZPublicApiCourseActivityEditorResponse
});

export const ZPublicApiCourseActivityPackageAttachResponse = z.object({
  activityId: z.string().uuid(),
  assetId: z.string().uuid(),
  title: z.string().optional().describe('Package title; only when the package was newly attached')
});

export const ZPublicApiCourseActivityIdResponse = z.object({
  activityId: z.string().uuid()
});

export const ZPublicApiCourseActivityResultsSummaryResponse = z.object({
  enrolled: z.number().int(),
  started: z.number().int(),
  completed: z.number().int(),
  passed: z.number().int(),
  averageScore: z.number().nullable()
});

export const ZPublicApiCourseActivityLearnerResponse = z.object({
  profileId: z.string().uuid(),
  fullname: z.string().nullable(),
  email: z.string().nullable(),
  status: z.enum(['not_started', 'in_progress', 'failed', 'completed']),
  passFail: z.enum(['passed', 'failed']).nullable(),
  scorePercent: z.number().nullable(),
  bestScorePercent: z.number().nullable(),
  timeSpentSeconds: z.number().int(),
  attempts: z.number().int(),
  lastLaunchedAt: z.string().nullable()
});

export const ZPublicApiCourseActivityResultsExtra = z.object({
  summary: ZPublicApiCourseActivityResultsSummaryResponse
});

const ZPublicApiCourseActivityInteractionResponse = z.object({
  index: z.number().int(),
  id: z.string().nullable(),
  type: z.string().nullable(),
  studentResponse: z.string().nullable(),
  result: z.string().nullable(),
  latency: z.string().nullable(),
  description: z.string().nullable(),
  correctResponse: z.string().nullable()
});

const ZPublicApiCourseActivityModuleEventResponse = z.object({
  kind: z.string(),
  detail: z.record(z.string(), z.unknown()),
  userAgent: z.string().nullable(),
  createdAt: z.string()
});

const ZPublicApiCourseActivityAttemptModuleResponse = z.object({
  unitId: z.string(),
  identifier: z.string(),
  title: z.string(),
  position: z.number().int(),
  tryId: z.string().nullable(),
  status: z.string(),
  completion: z.string(),
  success: z.string(),
  hasPassMark: z.boolean(),
  scaledScorePercent: z.number().nullable(),
  timeSpentSeconds: z.number().int(),
  location: z.string().nullable(),
  exit: z.string().nullable(),
  lastCommitAt: z.string().nullable(),
  interactions: z.array(ZPublicApiCourseActivityInteractionResponse),
  events: z.array(ZPublicApiCourseActivityModuleEventResponse)
});

export const ZPublicApiCourseActivityLearnerDetailResponse = z.object({
  profileId: z.string().uuid(),
  attempts: z.array(
    z.object({
      attemptNumber: z.number().int(),
      packageVersionNumber: z.number().int().nullable(),
      startedAt: z.string(),
      closedAt: z.string().nullable(),
      closeReason: z.string().nullable().describe('finished or replaced; null while open'),
      scorePercent: z.number().nullable(),
      ruleMet: z.boolean().describe('Whether the attempt met the activity completion rule'),
      modules: z.array(ZPublicApiCourseActivityAttemptModuleResponse)
    })
  )
});

export const ZPublicApiCourseActivityResetResponse = z.object({
  attempts: z.number().int().describe('Attempts deleted'),
  completions: z.number().int().describe('Completions deleted')
});

export const ZPublicApiCourseActivityResultsExportResponse = z.object({
  fileName: z.string(),
  mimeType: z.literal('text/csv'),
  csv: z.string().describe('The whole results table as CSV, one row per learner')
});

export const ZPublicApiCourseConvertResponse = z.object({
  id: z.string().uuid(),
  format: z.literal('standard')
});
