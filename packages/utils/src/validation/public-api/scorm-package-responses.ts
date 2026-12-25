import * as z from 'zod';

import {
  CONTENT_PACKAGE_FORMATS,
  CONTENT_PACKAGE_STATUSES,
  CONTENT_PACKAGE_UNIT_TYPES
} from '../../constants/activity';

const nullableTimestamp = z.string().nullable();

export const ZPublicApiScormPackageAssetResponse = z.object({
  id: z.string().uuid().describe('Package id used as assetId elsewhere'),
  title: z.string().nullable(),
  description: z.string().nullable(),
  status: z.string().describe('active, processing or archived'),
  byteSize: z.number().nullable().describe('Stored size of the current version in bytes'),
  createdAt: z.string(),
  updatedAt: nullableTimestamp
});

export const ZPublicApiScormPackageVersionResponse = z.object({
  id: z.string().uuid(),
  assetId: z.string().uuid(),
  versionNumber: z.number().int(),
  isCurrent: z.boolean(),
  status: z.enum(CONTENT_PACKAGE_STATUSES),
  format: z.enum(CONTENT_PACKAGE_FORMATS).nullable().describe('SCORM edition, known once the package is processed'),
  title: z.string().nullable().describe('Title read from the package manifest'),
  warnings: z.array(z.string()).describe('Manifest warnings such as has_sequencing'),
  error: z
    .object({ code: z.string(), message: z.string() })
    .nullable()
    .describe('Why processing failed; null otherwise'),
  zipBytes: z.number().nullable(),
  extractedBytes: z.number().nullable(),
  fileCount: z.number().int().nullable(),
  contentSha256: z.string().nullable(),
  processedAt: nullableTimestamp,
  replacedAt: nullableTimestamp,
  archivedAt: nullableTimestamp,
  createdAt: z.string(),
  updatedAt: z.string()
});

export const ZPublicApiScormPackageUnitResponse = z.object({
  id: z.string().uuid(),
  identifier: z.string(),
  parentIdentifier: z.string().nullable(),
  title: z.string(),
  position: z.number().int(),
  unitType: z.enum(CONTENT_PACKAGE_UNIT_TYPES),
  masteryScoreRaw: z.string().nullable().describe('Pass mark from 0 to 100 as a decimal string'),
  passingScoreScaled: z.string().nullable().describe('Scaled pass mark from -1 to 1 as a decimal string'),
  completionThreshold: z.string().nullable(),
  isVisible: z.boolean()
});

export const ZPublicApiScormPackageVersionStatResponse = z.object({
  versionId: z.string().uuid(),
  unitCount: z.number().int(),
  firstPassMark: z.number().nullable()
});

export const ZPublicApiScormPackageUploadResponse = z.object({
  asset: ZPublicApiScormPackageAssetResponse,
  version: ZPublicApiScormPackageVersionResponse,
  uploadUrl: z.string().describe('Send the ZIP here with one PUT and Content-Type application/zip, then process it.')
});

export const ZPublicApiScormPackageVersionUploadResponse = z.object({
  unchanged: z.boolean().describe('True when the declared hash matches the current version and nothing was created'),
  version: ZPublicApiScormPackageVersionResponse,
  uploadUrl: z.string().nullable().describe('PUT the ZIP here, then process the version; null when unchanged')
});

export const ZPublicApiScormPackageProcessResponse = z.object({
  version: ZPublicApiScormPackageVersionResponse,
  jobId: z.string().uuid().describe('Processing job; poll GET /scorm-packages/{assetId} until the version is ready'),
  status: z.string().describe('Job status'),
  stage: z.string().nullable().describe('Job stage')
});

export const ZPublicApiScormPackageMakeCurrentResponse = z.object({
  version: ZPublicApiScormPackageVersionResponse,
  closedAttempts: z.number().int().describe('Open attempts closed so learners restart on this version'),
  reopenedAttempts: z.number().int().describe('Attempts reopened because this version is back in use')
});

export const ZPublicApiScormPackageDetailResponse = z.object({
  asset: ZPublicApiScormPackageAssetResponse,
  versions: z.array(ZPublicApiScormPackageVersionResponse).describe('Every version, the version history'),
  currentVersion: ZPublicApiScormPackageVersionResponse.nullable(),
  units: z.array(ZPublicApiScormPackageUnitResponse).describe('Modules of the current version'),
  versionStats: z.array(ZPublicApiScormPackageVersionStatResponse),
  usedBy: z.array(
    z.object({
      activityId: z.string().uuid(),
      courseId: z.string().uuid(),
      title: z.string()
    })
  )
});

export const ZPublicApiScormPackageDownloadResponse = z.object({
  url: z.string().describe('Short-lived link to the current version ZIP')
});

export const ZPublicApiScormPackageCourseResponse = z.object({
  id: z.string().uuid().describe('Course id'),
  title: z.string(),
  slug: z.string().nullable(),
  activityId: z.string().uuid(),
  assetId: z.string().uuid()
});
