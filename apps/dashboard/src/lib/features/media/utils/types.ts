import type { MediaJobEnvelope } from '$features/jobs/utils/types';
import { classroomio, type InferResponseType } from '$lib/utils/services/api';

export type ListAssetsRequest = (typeof classroomio.organization)['assets']['$get'];
export type ListAssetsResponse = InferResponseType<ListAssetsRequest>;
export type ListAssetsSuccess = Extract<ListAssetsResponse, { success: true }>;
export type OrganizationAssets = ListAssetsSuccess['data'];

export type CreateAssetRequest = (typeof classroomio.organization)['assets']['$post'];
export type CreateAssetResponse = InferResponseType<CreateAssetRequest>;
export type CreateAssetSuccess = Extract<CreateAssetResponse, { success: true }>;
export type OrganizationAsset = CreateAssetSuccess['data'];

export type CreateAndAttachAssetRequest = (typeof classroomio.organization)['assets']['create-and-attach']['$post'];
export type CreateAndAttachAssetResponse = InferResponseType<CreateAndAttachAssetRequest>;
export type CreateAndAttachAssetSuccess = Extract<CreateAndAttachAssetResponse, { success: true }>;
export type CreateAndAttachAssetData = CreateAndAttachAssetSuccess['data'];

export type GetAssetRequest = (typeof classroomio.organization)['assets'][':assetId']['$get'];
export type GetAssetResponse = InferResponseType<GetAssetRequest>;
export type GetAssetSuccess = Extract<GetAssetResponse, { success: true }>;

export type UpdateAssetRequest = (typeof classroomio.organization)['assets'][':assetId']['$put'];
export type UpdateAssetResponse = InferResponseType<UpdateAssetRequest>;
export type UpdateAssetSuccess = Extract<UpdateAssetResponse, { success: true }>;
export type UpdateAssetData = UpdateAssetSuccess['data'];

export type DeleteAssetRequest = (typeof classroomio.organization)['assets'][':assetId']['$delete'];
export type DeleteAssetResponse = InferResponseType<DeleteAssetRequest>;
export type DeleteAssetSuccess = Extract<DeleteAssetResponse, { success: true }>;

export type GetAssetUsageRequest = (typeof classroomio.organization)['assets'][':assetId']['usage']['$get'];
export type GetAssetUsageResponse = InferResponseType<GetAssetUsageRequest>;
export type GetAssetUsageSuccess = Extract<GetAssetUsageResponse, { success: true }>;
export type AssetUsageGraph = GetAssetUsageSuccess['data'];
export type OrganizationAssetUsage = AssetUsageGraph['usages'][number];

export type AttachAssetRequest = (typeof classroomio.organization)['assets'][':assetId']['attach']['$post'];
export type AttachAssetResponse = InferResponseType<AttachAssetRequest>;
export type AttachAssetSuccess = Extract<AttachAssetResponse, { success: true }>;
export type AssetUsage = AttachAssetSuccess['data'];

export type DetachAssetRequest = (typeof classroomio.organization)['assets'][':assetId']['detach']['$post'];
export type DetachAssetResponse = InferResponseType<DetachAssetRequest>;
export type DetachAssetSuccess = Extract<DetachAssetResponse, { success: true }>;

export type ExportAssetsRequest = (typeof classroomio.organization)['assets']['export']['$get'];
export type ExportAssetsResponse = InferResponseType<ExportAssetsRequest>;
export type ExportAssetsSuccess = Extract<ExportAssetsResponse, { success: true }>;

export type GetAssetStorageRequest = (typeof classroomio.organization)['assets']['storage']['$get'];
export type GetAssetStorageResponse = InferResponseType<GetAssetStorageRequest>;
export type GetAssetStorageSuccess = Extract<GetAssetStorageResponse, { success: true }>;
export type AssetStorageSummary = GetAssetStorageSuccess['data'];

export type GetYouTubeMetadataRequest = (typeof classroomio.organization)['assets']['youtube-metadata']['$get'];
export type GetYouTubeMetadataResponse = InferResponseType<GetYouTubeMetadataRequest>;
export type GetYouTubeMetadataSuccess = Extract<GetYouTubeMetadataResponse, { success: true }>;
export type YouTubeMetadata = GetYouTubeMetadataSuccess['data'];

export type GetVimeoMetadataRequest = (typeof classroomio.organization)['assets']['vimeo-metadata']['$get'];
export type GetVimeoMetadataResponse = InferResponseType<GetVimeoMetadataRequest>;
export type GetVimeoMetadataSuccess = Extract<GetVimeoMetadataResponse, { success: true }>;
export type VimeoMetadata = GetVimeoMetadataSuccess['data'];

export type GetAssetTranscriptRequest = (typeof classroomio.organization)['assets'][':assetId']['transcript']['$get'];
export type GetAssetTranscriptResponse = InferResponseType<GetAssetTranscriptRequest>;
export type GetAssetTranscriptSuccess = Extract<GetAssetTranscriptResponse, { success: true }>;
export type AssetTranscriptPayload = GetAssetTranscriptSuccess['data'];

export type UpdateAssetTranscriptRequest =
  (typeof classroomio.organization)['assets'][':assetId']['transcript']['$put'];
export type UpdateAssetTranscriptResponse = InferResponseType<UpdateAssetTranscriptRequest>;
export type UpdateAssetTranscriptSuccess = Extract<UpdateAssetTranscriptResponse, { success: true }>;
export type TranscriptSegment = NonNullable<AssetTranscriptPayload>['segments'][number];

export type SelectAssetThumbnailRequest = (typeof classroomio.organization)['assets'][':assetId']['thumbnail']['$put'];
export type SelectAssetThumbnailResponse = InferResponseType<SelectAssetThumbnailRequest>;
export type SelectAssetThumbnailSuccess = Extract<SelectAssetThumbnailResponse, { success: true }>;

export type RegenerateAssetThumbnailRequest =
  (typeof classroomio.jobs.media.asset)[':assetId']['regenerate-thumbnail']['$post'];
export type RegenerateAssetThumbnailResponse = InferResponseType<RegenerateAssetThumbnailRequest>;
export type RegenerateAssetThumbnailSuccess = Extract<RegenerateAssetThumbnailResponse, { success: true }>;

export type AssetKindFilter = 'all' | 'video' | 'document' | 'html' | 'image' | 'audio' | 'scorm' | 'other';
export type AssetStatusFilter = 'all' | 'active' | 'archived';

export type MediaUploadKind = 'video' | 'document' | 'image' | 'scorm';

export type MediaUploadTypedKind = Exclude<MediaUploadKind, 'scorm'>;

export type AddMediaVideoTab = 'upload' | 'youtube' | 'vimeo' | 'embed' | 'library' | 'google_drive';

export type AddMediaLinkProvider = Extract<AddMediaVideoTab, 'youtube' | 'vimeo' | 'embed'>;

export interface AddMediaLinkPreview {
  status: 'loading' | 'found' | 'missing';
  title: string;
  thumbnailUrl: string | null;
}

export interface MediaUploadSummary {
  key: string;
  values: Record<string, number>;
}

export type MediaUploadStatus = 'queued' | 'uploading' | 'processing' | 'done' | 'error';

export type MediaUploadItem = {
  id: string;
  file: File;
  kind: MediaUploadKind;
  status: MediaUploadStatus;
  progress: number;
  errorMessage: string | null;
};

export type MediaUploadView = 'closed' | 'dialog' | 'minimized';

export type MediaUploadRejectionReason = 'unsupported_type' | 'too_large' | 'too_many';

export type MediaUploadRejection = {
  file: File;
  reason: MediaUploadRejectionReason;
  maxBytes?: number;
};

export type MediaUploadSizeLimits = Record<MediaUploadKind, number>;

export type MediaFileTransferOptions = {
  signal: AbortSignal;
  onProgress: (percent: number) => void;
  /** Called once the bytes are sent, when the server still has to prepare the file. */
  onProcessing: () => void;
};

export type ThumbnailJob = MediaJobEnvelope['job'];
export type RegenerateThumbnailsResult = { jobId: string } | { conflict: true } | null;
