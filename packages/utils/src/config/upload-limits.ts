const BYTES_PER_MB = 1024 * 1024;

function parseUploadLimitMb(value: string | undefined, defaultMb: number): number {
  if (value === undefined || value === '') {
    return defaultMb;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return defaultMb;
  }

  return parsed;
}

export type UploadLimits = {
  documentMb: number;
  imageMb: number;
  videoMb: number;
  exerciseFileMb: number;
  agentDocumentMb: number;
  landingImageMb: number;
  thumbnailMb: number;
  scormMb: number;
  migrationMb: number;
  migrationRunMb: number;
  migrationFiles: number;
  documentBytes: number;
  imageBytes: number;
  videoBytes: number;
  exerciseFileBytes: number;
  agentDocumentBytes: number;
  landingImageBytes: number;
  thumbnailBytes: number;
  scormBytes: number;
  migrationBytes: number;
  migrationRunBytes: number;
};

export type UploadLimitEnv = {
  UPLOAD_MAX_DOCUMENT_MB?: string;
  UPLOAD_MAX_IMAGE_MB?: string;
  UPLOAD_MAX_VIDEO_MB?: string;
  UPLOAD_MAX_EXERCISE_FILE_MB?: string;
  UPLOAD_MAX_AGENT_DOCUMENT_MB?: string;
  UPLOAD_MAX_LANDING_IMAGE_MB?: string;
  UPLOAD_MAX_THUMBNAIL_MB?: string;
  UPLOAD_MAX_SCORM_MB?: string;
  UPLOAD_MAX_MIGRATION_MB?: string;
  UPLOAD_MAX_MIGRATION_RUN_MB?: string;
  UPLOAD_MAX_MIGRATION_FILES?: string;
};

export const UPLOAD_DEFAULT_SCORM_MB = 500;
export const UPLOAD_DEFAULT_MIGRATION_MB = 500;
export const UPLOAD_DEFAULT_MIGRATION_RUN_MB = 10240;
export const UPLOAD_DEFAULT_MIGRATION_FILES = 50;

export function resolveUploadLimits(env: UploadLimitEnv): UploadLimits {
  const documentMb = parseUploadLimitMb(env.UPLOAD_MAX_DOCUMENT_MB, 5);
  const imageMb = parseUploadLimitMb(env.UPLOAD_MAX_IMAGE_MB, 5);
  const videoMb = parseUploadLimitMb(env.UPLOAD_MAX_VIDEO_MB, 1024);
  const exerciseFileMb = parseUploadLimitMb(env.UPLOAD_MAX_EXERCISE_FILE_MB, 2);
  const agentDocumentMb = parseUploadLimitMb(env.UPLOAD_MAX_AGENT_DOCUMENT_MB, 5);
  const landingImageMb = parseUploadLimitMb(env.UPLOAD_MAX_LANDING_IMAGE_MB, 0.5);
  const thumbnailMb = parseUploadLimitMb(env.UPLOAD_MAX_THUMBNAIL_MB, 5);
  const scormMb = parseUploadLimitMb(env.UPLOAD_MAX_SCORM_MB, UPLOAD_DEFAULT_SCORM_MB);
  const migrationMb = parseUploadLimitMb(env.UPLOAD_MAX_MIGRATION_MB, UPLOAD_DEFAULT_MIGRATION_MB);
  const migrationRunMb = parseUploadLimitMb(env.UPLOAD_MAX_MIGRATION_RUN_MB, UPLOAD_DEFAULT_MIGRATION_RUN_MB);
  const migrationFiles = Math.max(
    1,
    Math.floor(parseUploadLimitMb(env.UPLOAD_MAX_MIGRATION_FILES, UPLOAD_DEFAULT_MIGRATION_FILES))
  );

  return {
    documentMb,
    imageMb,
    videoMb,
    exerciseFileMb,
    agentDocumentMb,
    landingImageMb,
    thumbnailMb,
    scormMb,
    migrationMb,
    migrationRunMb,
    migrationFiles,
    documentBytes: documentMb * BYTES_PER_MB,
    imageBytes: imageMb * BYTES_PER_MB,
    videoBytes: videoMb * BYTES_PER_MB,
    exerciseFileBytes: exerciseFileMb * BYTES_PER_MB,
    agentDocumentBytes: agentDocumentMb * BYTES_PER_MB,
    landingImageBytes: landingImageMb * BYTES_PER_MB,
    thumbnailBytes: thumbnailMb * BYTES_PER_MB,
    scormBytes: scormMb * BYTES_PER_MB,
    migrationBytes: migrationMb * BYTES_PER_MB,
    migrationRunBytes: migrationRunMb * BYTES_PER_MB
  };
}

export const AVATAR_IMAGE_MAX_MB = 2;

export const IMAGE_UPLOAD_PURPOSES = ['content', 'cover', 'avatar'] as const;
export type ImageUploadPurpose = (typeof IMAGE_UPLOAD_PURPOSES)[number];

/**
 * Largest image, in bytes, the dashboard accepts for this purpose: content for lesson and exercise images,
 * cover for banners, backgrounds and favicons, avatar for logos, photos and certificate images.
 */
export function getImageUploadLimitBytes(purpose: ImageUploadPurpose, limits: UploadLimits): number {
  const purposeLimitBytes: Record<ImageUploadPurpose, number> = {
    content: limits.imageBytes,
    cover: limits.landingImageBytes,
    avatar: AVATAR_IMAGE_MAX_MB * BYTES_PER_MB
  };

  return Math.min(purposeLimitBytes[purpose], limits.imageBytes);
}
