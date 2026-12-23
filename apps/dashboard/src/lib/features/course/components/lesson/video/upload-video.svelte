<script lang="ts">
  import { UpgradeBanner } from '$features/ui';
  import { lessonVideoUpload, cancelVideoUpload } from '$features/course/components/lesson/store';
  import { lessonApi } from '$features/course/api';
  import { addLessonVideos, isCapturingVideoPicks } from '../media-picks';
  import { canUploadLessonMedia, currentOrgLimits } from '$lib/utils/store/org';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { splitFilesByStorage } from '$features/media/utils';
  import { formatStorageBytes } from '@cio/utils/plans';
  import { t } from '$lib/utils/functions/translations';
  import { VideoUploader } from '$lib/utils/services/courses/presign';
  import { MediaUploader } from './media-uploader';
  import { encodeAndUploadHls, cleanupAbortedHlsUpload, type HlsEncodeProgress } from './hls-encoder';
  import { env as publicEnv } from '$env/dynamic/public';
  import { Button } from '@cio/ui/base/button';
  import * as FileDropZone from '@cio/ui/custom/file-drop-zone';
  import { displaySize } from '@cio/ui/custom/file-drop-zone';
  import { UploadFileCard } from '@cio/ui/custom/upload-file-card';
  import type { UploadFileCardLabels, UploadFileCardStatus } from '@cio/ui/custom/upload-file-card';
  import type { FileRejectedReason } from '@cio/ui/custom/file-drop-zone';
  import { mediaApi } from '$features/media/api';
  import { JobPoller, jobsApi, processingLabel, type MediaJobEnvelope } from '$features/jobs';
  import { onDestroy } from 'svelte';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';

  const ADD_VIDEO = 'course.navItem.lessons.materials.tabs.video.add_video';

  interface Props {
    lessonId?: string;
  }

  let { lessonId: _lessonId = '' }: Props = $props();

  let fileBytes = $state(0);
  let hlsProgress: HlsEncodeProgress | null = $state(null);
  let hlsAbortController: AbortController | null = null;
  let hlsReservedAssetId: string | null = $state(null);

  /**
   * HLS is the default upload path on Cloud. Self-hosted installs fall
   * back to raw-MP4 upload (no R2 + tenant-router edge dependency).
   */
  const hlsEnabled = $derived(publicEnv.PUBLIC_IS_SELFHOSTED !== 'true');

  let formRes: {
    url?: string;
    fileKey?: string;
    status?: number;
    type?: string;
    message?: string;
    thumbnailUrl?: string;
  } | null = $state(null);
  let isLoaded = $state(false);
  let fileName = $state('');
  let processingJob: MediaJobEnvelope['job'] | null = $state(null);
  let activePoller: JobPoller<MediaJobEnvelope> | null = null;
  let processingPollId = 0;

  const isDisabled = $derived($lessonVideoUpload.isUploading || !$canUploadLessonMedia);

  const uploadLimits = getResolvedUploadLimits();
  const maxVideoSize = uploadLimits.videoBytes;

  const videoUploader = new VideoUploader();
  const mediaUploader = new MediaUploader();

  /** Stops following the current video's processing. Replies still on their way are ignored. */
  function stopProcessingPoll() {
    processingPollId += 1;
    activePoller?.stop();
    activePoller = null;
    processingJob = null;
  }

  function startProcessingPoll(assetId: string) {
    stopProcessingPoll();
    const pollId = processingPollId;

    void (async () => {
      const runs = await jobsApi.getMediaJobsForAsset(assetId);
      const latest = runs?.[0];
      if (!latest || pollId !== processingPollId) return;

      processingJob = latest.job;
      if (latest.job.status === 'completed' || latest.job.status === 'failed' || latest.job.status === 'canceled') {
        return;
      }

      activePoller = new JobPoller<MediaJobEnvelope>({
        fetch: () => jobsApi.getMediaJob(latest.job.id),
        onUpdate: (envelope) => {
          if (pollId === processingPollId) processingJob = envelope.job;
        }
      });
      activePoller.start();
    })();
  }

  onDestroy(stopProcessingPoll);

  async function handleUpload(files: File[]) {
    const videoFile = files[0];
    if (!videoFile) return;

    fileName = videoFile.name;
    fileBytes = videoFile.size;

    if (!$canUploadLessonMedia) {
      formRes = {
        type: 'AUTHORIZATION_ERROR',
        status: 403,
        message: t.get('upgrade.required')
      };
      isLoaded = true;
      openLimitReachedPrompt(null);
      return;
    }

    const storageUsage = $currentOrgLimits.storageBytes;
    const { overLimit } = splitFilesByStorage([videoFile], storageUsage, 0);
    if (overLimit.length > 0 && storageUsage?.limit != null) {
      const storageLimitLabel = formatStorageBytes(storageUsage.limit);
      const storageFullMessage = t.get('upgrade.storage_full', { limit: storageLimitLabel });

      formRes = {
        type: 'AUTHORIZATION_ERROR',
        status: 403,
        message: storageFullMessage
      };
      isLoaded = true;
      openLimitReachedPrompt('storageBytes');
      return;
    }

    videoUploader.initUpload();

    if (hlsEnabled) {
      hlsAbortController = new AbortController();
      hlsReservedAssetId = null;
      try {
        const result = await encodeAndUploadHls({
          file: videoFile,
          title: videoFile.name,
          signal: hlsAbortController.signal,
          onAssetReserved: (assetId) => {
            hlsReservedAssetId = assetId;
          },
          onProgress: (p) => {
            hlsProgress = p;
            $lessonVideoUpload.uploadProgress = p.percent;
          }
        });
        hlsReservedAssetId = null;

        const lessonVideoPosition = Array.isArray(lessonApi.lesson?.videos) ? lessonApi.lesson?.videos.length : 0;
        if (_lessonId) {
          await mediaApi.attachAsset(result.assetId, {
            targetType: 'lesson',
            targetId: _lessonId,
            slotType: 'lesson_video',
            position: lessonVideoPosition
          });
        }

        const hlsManifestUrl = `/hls/${result.assetId}/master.m3u8`;
        if (_lessonId || isCapturingVideoPicks()) {
          addLessonVideos([
            {
              type: 'upload',
              link: hlsManifestUrl,
              assetId: result.assetId,
              fileName: videoFile.name,
              metadata: {
                fileName: videoFile.name,
                createdAt: new Date().toISOString(),
                hls: true,
                sourceWidth: result.sourceWidth,
                sourceHeight: result.sourceHeight,
                hlsRenditions: result.hlsRenditions,
                hls1080Status: result.hls1080Status
              }
            } as {
              type: 'upload';
              link: string;
              assetId?: string;
              metadata?: Record<string, unknown>;
              fileName?: string;
            }
          ]);
        }

        formRes = {
          url: hlsManifestUrl,
          fileKey: result.manifestKey,
          status: 200,
          thumbnailUrl: result.thumbnailUrl
        };
        startProcessingPoll(result.assetId);
        isLoaded = true;
        return;
      } catch (err) {
        console.error('HLS encode failed', err);
        hlsReservedAssetId = null;
        formRes = {
          type: 'INTERNAL_ERROR',
          status: 500,
          message: err instanceof Error ? err.message : t.get('hls_upload.error.encode_failed')
        };
        isLoaded = true;
        return;
      } finally {
        $lessonVideoUpload.isUploading = false;
      }
    }

    try {
      const { url: presignedUrl, fileKey } = await videoUploader.getPresignedUrl(videoFile);

      const [, thumbnailResult] = await Promise.all([
        videoUploader.uploadFile({
          url: presignedUrl,
          file: videoFile
        }),
        mediaUploader.uploadVideoThumbnail(videoFile)
      ]);

      const { urls: presignedUrls } = await videoUploader.getDownloadPresignedUrl([fileKey]);

      formRes = {
        url: presignedUrls[fileKey],
        fileKey: fileKey,
        status: 200,
        thumbnailUrl: thumbnailResult?.url
      };

      const thumbnailUrl = thumbnailResult?.url;
      const durationSeconds = thumbnailResult?.durationSeconds;
      const normalizedDurationSeconds =
        durationSeconds != null && Number.isFinite(durationSeconds)
          ? Math.max(0, Math.round(durationSeconds))
          : undefined;

      const metadata: {
        fileName?: string;
        createdAt?: string;
        duration?: number;
      } = {
        fileName: videoFile.name,
        createdAt: new Date().toISOString()
      };
      if (normalizedDurationSeconds != null) metadata.duration = normalizedDurationSeconds;

      const lessonVideoPosition = Array.isArray(lessonApi.lesson?.videos) ? lessonApi.lesson?.videos.length : 0;
      const asset = await mediaApi.registerUploadedVideo({
        lessonId: _lessonId,
        position: lessonVideoPosition,
        fileKey,
        videoUrl: formRes.url!,
        fileName: videoFile.name,
        mimeType: videoFile.type,
        byteSize: videoFile.size,
        thumbnailUrl,
        durationSeconds: normalizedDurationSeconds
      });
      const assetId = asset?.id;

      if (_lessonId || isCapturingVideoPicks()) {
        addLessonVideos([
          {
            type: 'upload',
            link: formRes.url!,
            key: formRes?.fileKey,
            assetId,
            fileName: videoFile.name,
            metadata
          } as {
            type: 'upload';
            link: string;
            key?: string;
            assetId?: string;
            metadata?: Record<string, unknown>;
            fileName?: string;
          }
        ]);
      }

      if (assetId) {
        startProcessingPoll(assetId);
      }

      isLoaded = false;
    } catch (err: any) {
      console.error('Error uploading video', err, '\n\n', err.response);

      if ($lessonVideoUpload.isCancelled) {
        formRes = {
          type: 'CANCELLED',
          status: 0,
          message: t.get(`${ADD_VIDEO}.upload_cancelled`)
        };
      } else if (err.response) {
        formRes = err.response.data;
      } else {
        let message = 'An error occurred while uploading the video';
        if (err instanceof Error) {
          message = err.message;
        }
        formRes = {
          type: 'INTERNAL_ERROR',
          status: 500,
          message
        };
      }
    } finally {
      videoUploader.abortController = null;
      isLoaded = true;
      $lessonVideoUpload.isUploading = false;
    }
  }

  function onFileRejected({ reason, file }: { reason: FileRejectedReason; file: File }) {
    fileName = file.name;
    fileBytes = file.size;

    if (reason === 'File type not allowed') {
      formRes = {
        type: 'UNSUPPORTED_FORMAT',
        status: 415,
        message: t.get(`${ADD_VIDEO}.unsupported_format`)
      };
      isLoaded = true;
      return;
    }

    formRes = {
      type: 'FILE_TOO_LARGE',
      status: 413,
      message: t.get(`${ADD_VIDEO}.maximum_size`, { size: displaySize(maxVideoSize) })
    };
    isLoaded = true;
  }

  function tryAgain() {
    stopProcessingPoll();
    formRes = null;
    hlsProgress = null;
    isLoaded = false;
    $lessonVideoUpload.isUploading = false;
    $lessonVideoUpload.uploadProgress = 0;
  }

  function cancelUpload() {
    videoUploader.abortController?.abort();
    hlsAbortController?.abort();

    const reservedAssetId = hlsReservedAssetId;
    hlsReservedAssetId = null;
    if (reservedAssetId) {
      void cleanupAbortedHlsUpload(reservedAssetId);
    }

    cancelVideoUpload();

    formRes = null;
    isLoaded = false;
    $lessonVideoUpload.uploadProgress = 0;
  }

  const isProcessing = $derived.by(() => {
    const status = processingJob?.status;

    return status !== undefined && status !== 'completed' && status !== 'failed' && status !== 'canceled';
  });
  const processingText = $derived.by(() => {
    const job = processingJob;
    if (!job) return null;

    return processingLabel(job.stage, job.status);
  });
  const processingEndedEarly = $derived.by(() => {
    const status = processingJob?.status;

    return status === 'failed' || status === 'canceled';
  });
  const cardStatus = $derived.by<UploadFileCardStatus>(() => {
    if ($lessonVideoUpload.isUploading) return 'uploading';
    if (formRes?.status !== 200) return 'error';
    if (isProcessing) return 'processing';
    if (processingEndedEarly) return 'error';

    return 'done';
  });
  const isUploadFinished = $derived.by(
    () => cardStatus === 'done' || (cardStatus === 'error' && formRes?.status === 200)
  );
  const cardLabels: UploadFileCardLabels = $derived({
    queued: $t('media_manager.upload.status.queued'),
    processing: processingText ?? $t('media_manager.upload.status.processing'),
    completed: $t('media_manager.upload.status.completed'),
    failed: (isUploadFinished && processingText) || $t('media_manager.upload.status.failed'),
    retry: $t('media_manager.upload.status.retry'),
    remove: $t('media_manager.upload.status.remove'),
    uploading: (percent) =>
      hlsProgress
        ? `${$t(`hls_upload.stage.${hlsProgress.stage}`)} ${percent}%`
        : $t('media_manager.upload.status.uploading_progress', { percent }),
    transferred: (uploaded, total) => $t('media_manager.upload.status.size_progress', { uploaded, total })
  });
  const showCard = $derived($lessonVideoUpload.isUploading || isLoaded);
</script>

<div class="flex min-h-0 flex-1 flex-col gap-4">
  <UpgradeBanner onClick={() => ($lessonVideoUpload.isModalOpen = false)}>
    {$t(`${ADD_VIDEO}.upgrade`)}
  </UpgradeBanner>

  {#if showCard}
    <UploadFileCard
      name={fileName}
      size={fileBytes}
      status={cardStatus}
      progress={$lessonVideoUpload.uploadProgress}
      errorMessage={isUploadFinished ? null : (formRes?.message ?? $t(`${ADD_VIDEO}.unsupported_format`))}
      labels={cardLabels}
      onRemove={isUploadFinished ? undefined : cardStatus === 'uploading' ? cancelUpload : tryAgain}
      onRetry={isUploadFinished ? undefined : tryAgain}
    />
  {:else}
    <div class={['flex flex-1 flex-col', isDisabled && 'pointer-events-none opacity-50']}>
      <FileDropZone.Root
        accept="video/*"
        maxFiles={1}
        fileCount={0}
        maxFileSize={maxVideoSize}
        onUpload={handleUpload}
        {onFileRejected}
      >
        <FileDropZone.Trigger
          class="flex-1"
          label={$t(`${ADD_VIDEO}.select_file`)}
          formatMaxFiles={(count) => $t(`${ADD_VIDEO}.max_files`, { count })}
          formatMaxFilesAndSize={(size) => $t(`${ADD_VIDEO}.max_files_and_size`, { size })}
          formatMaxSize={() => $t(`${ADD_VIDEO}.size`)}
        />
      </FileDropZone.Root>
    </div>
  {/if}

  {#if isUploadFinished && showCard}
    <div class="mt-auto flex justify-end">
      <Button testId="lesson-video-upload-done" onclick={() => ($lessonVideoUpload.isModalOpen = false)}>
        {$t('course.navItem.lessons.materials.button_done')}
      </Button>
    </div>
  {/if}
</div>
