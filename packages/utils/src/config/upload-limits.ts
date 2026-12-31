const BYTES_PER_MB = 1024 * 1024;

function parseUploadLimit(value: string | undefined, defaultMb: number): { mb: number; bytes: number } {
  const parsed = value === undefined || value === '' ? NaN : Number(value);
  const bytes = Math.floor(parsed * BYTES_PER_MB);

  if (!Number.isFinite(parsed) || parsed <= 0 || bytes > Number.MAX_SAFE_INTEGER) {
    return { mb: defaultMb, bytes: defaultMb * BYTES_PER_MB };
  }

  return { mb: parsed, bytes };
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
  documentBytes: number;
  imageBytes: number;
  videoBytes: number;
  exerciseFileBytes: number;
  agentDocumentBytes: number;
  landingImageBytes: number;
  thumbnailBytes: number;
  scormBytes: number;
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
};

export const UPLOAD_DEFAULT_SCORM_MB = 500;

export function resolveUploadLimits(env: UploadLimitEnv): UploadLimits {
  const document = parseUploadLimit(env.UPLOAD_MAX_DOCUMENT_MB, 5);
  const image = parseUploadLimit(env.UPLOAD_MAX_IMAGE_MB, 5);
  const video = parseUploadLimit(env.UPLOAD_MAX_VIDEO_MB, 1024);
  const exerciseFile = parseUploadLimit(env.UPLOAD_MAX_EXERCISE_FILE_MB, 2);
  const agentDocument = parseUploadLimit(env.UPLOAD_MAX_AGENT_DOCUMENT_MB, 5);
  const landingImage = parseUploadLimit(env.UPLOAD_MAX_LANDING_IMAGE_MB, 0.5);
  const thumbnail = parseUploadLimit(env.UPLOAD_MAX_THUMBNAIL_MB, 5);
  const scorm = parseUploadLimit(env.UPLOAD_MAX_SCORM_MB, UPLOAD_DEFAULT_SCORM_MB);

  return {
    documentMb: document.mb,
    imageMb: image.mb,
    videoMb: video.mb,
    exerciseFileMb: exerciseFile.mb,
    agentDocumentMb: agentDocument.mb,
    landingImageMb: landingImage.mb,
    thumbnailMb: thumbnail.mb,
    scormMb: scorm.mb,
    documentBytes: document.bytes,
    imageBytes: image.bytes,
    videoBytes: video.bytes,
    exerciseFileBytes: exerciseFile.bytes,
    agentDocumentBytes: agentDocument.bytes,
    landingImageBytes: landingImage.bytes,
    thumbnailBytes: thumbnail.bytes,
    scormBytes: scorm.bytes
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
