<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { Button } from '@cio/ui/base/button';
  import { Progress } from '@cio/ui/base/progress';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import * as FileDropZone from '@cio/ui/custom/file-drop-zone';
  import type { FileRejectedReason } from '@cio/ui/custom/file-drop-zone';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import MediaPlayer from '@cio/ui/custom/media-player/media-player.svelte';
  import type { HlsCookieGrant } from '@cio/ui/custom/media-player';
  import ImagePlusIcon from '@lucide/svelte/icons/image-plus';
  import ImagesIcon from '@lucide/svelte/icons/images';
  import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';

  import ThumbnailFrameDialog from './thumbnail-frame-dialog.svelte';
  import { processingLabel } from '$features/jobs';
  import { mediaApi, ThumbnailJobWatcher } from '$features/media/api';
  import type { OrganizationAsset } from '$features/media/utils';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { uploadImage } from '$lib/utils/services/upload';
  import { classroomio } from '$lib/utils/services/api';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';

  function buildHlsUrl(asset: OrganizationAsset): string | null {
    if (!asset.hlsManifestKey) return null;

    const built = classroomio.hls[':assetId']['*'].$url({ param: { assetId: asset.id } });
    return built.toString().replace(/\/\*$/, '') + '/master.m3u8';
  }

  async function mintHlsCookie(assetId: string): Promise<HlsCookieGrant> {
    const response = await classroomio.organization.assets[':assetId'].hls.cookie.$post({ param: { assetId } });
    const body = await response.json();

    return { expiresInSeconds: body.data.expiresInSeconds };
  }

  interface Props {
    open?: boolean;
    asset?: OrganizationAsset | null;
    onThumbnailSaved?: (asset: OrganizationAsset) => void;
  }

  const uploadLimits = getResolvedUploadLimits();
  const thumbnailMaxSize = uploadLimits.thumbnailBytes;
  const UPLOAD_INPUT_ID = 'manage-thumbnail-upload-input';

  let { open = $bindable(false), asset = null, onThumbnailSaved }: Props = $props();

  let selectedUrl = $state<string | null>(null);
  let customUrl = $state<string | null>(null);
  let videoUrl = $state<string | null>(null);
  let playerRef = $state<ReturnType<typeof MediaPlayer> | null>(null);
  let isVideoLoading = $state(false);
  let isUploading = $state(false);
  let isSaving = $state(false);
  let isFrameDialogOpen = $state(false);

  const candidates = $derived((asset?.thumbnailCandidates ?? []) as string[]);
  const currentThumbnail = $derived(asset?.thumbnailUrl ?? null);
  const hasSelection = $derived(Boolean(selectedUrl) && selectedUrl !== currentThumbnail);
  const uploadedThumbnail = $derived(customUrl !== null && customUrl === selectedUrl ? customUrl : null);
  const frameThumbnail = $derived(selectedUrl !== null && candidates.includes(selectedUrl) ? selectedUrl : null);

  const jobWatcher = new ThumbnailJobWatcher((refreshed) => {
    asset = refreshed;
    selectedUrl = refreshed.thumbnailUrl ?? ((refreshed.thumbnailCandidates ?? []) as string[])[0] ?? null;
  });
  const activeAssetId = $derived(asset?.id ?? null);
  const isProcessing = $derived(jobWatcher.isProcessing);

  $effect(() => {
    if (!open || !activeAssetId) return;

    untrack(() => {
      if (!asset) return;

      selectedUrl = asset.thumbnailUrl ?? candidates[0] ?? null;
      customUrl = null;
      void loadVideoPreview(asset);
      if (asset.kind === 'video') void jobWatcher.attach(asset.id);
    });
  });

  onDestroy(() => jobWatcher.stop());

  async function loadVideoPreview(target: OrganizationAsset) {
    if (target.kind !== 'video') {
      videoUrl = null;
      return;
    }

    isVideoLoading = true;
    try {
      videoUrl = await mediaApi.getVideoPlaybackUrl(target);
    } finally {
      isVideoLoading = false;
    }
  }

  function resetState() {
    jobWatcher.stop();
    selectedUrl = null;
    customUrl = null;
    videoUrl = null;
    isUploading = false;
    isSaving = false;
    isFrameDialogOpen = false;
  }

  function handleFrameSelected(url: string, updatedAsset: OrganizationAsset) {
    asset = updatedAsset;
    selectedUrl = url;
    playerRef?.setPoster(url);
  }

  function removeUploadedThumbnail() {
    customUrl = null;
    selectedUrl = asset?.thumbnailUrl ?? candidates[0] ?? null;
    if (selectedUrl) playerRef?.setPoster(selectedUrl);
  }

  function openUploadPicker() {
    document.getElementById(UPLOAD_INPUT_ID)?.click();
  }

  async function handleCustomUpload(files: File[]) {
    const file = files[0];
    if (!file) return;

    isUploading = true;
    try {
      const url = await uploadImage(file);
      customUrl = url;
      selectedUrl = url;
      playerRef?.setPoster(url);
      snackbar.success('snackbar.media_manager.thumbnail_uploaded');
    } catch {
      snackbar.error('snackbar.media_manager.thumbnail_upload_failed');
    } finally {
      isUploading = false;
    }
  }

  function handleUploadRejected({ reason }: { reason: FileRejectedReason }) {
    if (reason === 'Maximum file size exceeded') {
      snackbar.error('snackbar.media_manager.thumbnail_too_large');
      return;
    }
    snackbar.error('snackbar.media_manager.thumbnail_invalid');
  }

  async function save() {
    if (!asset || !selectedUrl || !hasSelection) return;

    isSaving = true;
    try {
      const updated = await mediaApi.selectThumbnail(asset.id, selectedUrl);
      if (!updated) return;
      asset = updated;
      onThumbnailSaved?.(updated);
      open = false;
    } finally {
      isSaving = false;
    }
  }
</script>

<Dialog.Root
  bind:open
  onOpenChange={(isOpen) => {
    if (!isOpen) resetState();
  }}
>
  <Dialog.Content
    class="isolate max-h-[85vh] w-[95%] max-w-3xl! grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden pb-0"
  >
    <Dialog.Header>
      <Dialog.Title>{$t('media_manager.thumbnails.manage_title')}</Dialog.Title>
      <Dialog.Description>{$t('media_manager.thumbnails.manage_description')}</Dialog.Description>
    </Dialog.Header>

    {#if asset}
      {@const activeAsset = asset}
      <div class="min-h-0 overflow-y-auto">
        <div class="space-y-5 p-1">
          <div class="ui:bg-muted/40 mx-auto aspect-video w-full max-w-lg overflow-hidden rounded-md border">
            {#if isVideoLoading}
              <Skeleton class="h-full w-full" />
            {:else if activeAsset.hlsManifestKey}
              {@const hlsUrl = buildHlsUrl(activeAsset)}
              {#if hlsUrl}
                <MediaPlayer
                  bind:this={playerRef}
                  source={{
                    type: 'upload',
                    url: hlsUrl,
                    hls: true,
                    metadata: { thumbnailUrl: selectedUrl ?? customUrl ?? activeAsset.thumbnailUrl ?? undefined }
                  }}
                  options={{
                    controls: true,
                    playsinline: true,
                    onBeforeHlsLoad: () => mintHlsCookie(activeAsset.id),
                    playbackErrorLabel: $t('course.navItem.lessons.materials.tabs.video.playback_error'),
                    playbackReloadLabel: $t('course.navItem.lessons.materials.tabs.video.playback_reload')
                  }}
                />
              {/if}
            {:else if videoUrl}
              <!-- svelte-ignore a11y_media_has_caption -->
              <video
                controls
                preload="metadata"
                poster={selectedUrl ?? customUrl ?? activeAsset.thumbnailUrl ?? undefined}
                src={videoUrl}
                class="h-full w-full bg-black"
              ></video>
            {:else}
              <div class="ui:text-muted-foreground flex h-full w-full items-center justify-center text-sm">
                {$t('media_manager.thumbnails.preview_unavailable')}
              </div>
            {/if}
          </div>

          {#if jobWatcher.job && isProcessing}
            {@const runningJob = jobWatcher.job}
            <div
              role="status"
              aria-live="polite"
              data-testid="thumbnail-processing-banner"
              class="ui:bg-muted/40 space-y-2 rounded-md border p-3"
            >
              <div class="flex items-center gap-2 text-sm font-medium">
                <LoaderCircleIcon class="size-4 animate-spin" />
                {$t('media_manager.thumbnails.generating_title')}
                {#if runningJob.progressPercent !== null && runningJob.progressPercent !== undefined}
                  <span class="ui:text-muted-foreground ml-auto text-xs font-normal">{runningJob.progressPercent}%</span
                  >
                {/if}
              </div>
              <Progress value={runningJob.progressPercent ?? 0} max={100} />
              <p class="ui:text-muted-foreground text-xs">{processingLabel(runningJob.stage, runningJob.status)}</p>
            </div>
          {:else if jobWatcher.failureMessage}
            <p role="alert" class="ui:text-destructive text-sm" data-testid="thumbnail-job-error">
              {jobWatcher.failureMessage}
            </p>
          {/if}

          <div class="space-y-2">
            <p class="text-sm font-medium">{$t('media_manager.thumbnails.thumbnail_heading')}</p>
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <FileDropZone.Root
                id={UPLOAD_INPUT_ID}
                accept={FileDropZone.ACCEPT_IMAGE}
                maxFiles={1}
                fileCount={0}
                maxFileSize={thumbnailMaxSize}
                onUpload={handleCustomUpload}
                onFileRejected={handleUploadRejected}
              >
                {#if uploadedThumbnail}
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger
                      class="ui:focus-visible:ring-ring relative aspect-video w-full overflow-hidden rounded-md border border-dashed focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <img
                        src={uploadedThumbnail}
                        alt={$t('media_manager.thumbnails.custom_preview_alt')}
                        class="h-full w-full object-cover"
                      />
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content align="start">
                      <DropdownMenu.Item onclick={openUploadPicker}>
                        <span class="flex items-center gap-2">
                          <PencilIcon size={14} />
                          {$t('media_manager.thumbnails.change')}
                        </span>
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onclick={removeUploadedThumbnail}>
                        <span class="flex items-center gap-2">
                          <Trash2Icon size={14} />
                          {$t('media_manager.thumbnails.remove')}
                        </span>
                      </DropdownMenu.Item>
                    </DropdownMenu.Content>
                  </DropdownMenu.Root>
                {:else}
                  <FileDropZone.Trigger
                    class={`block ${isUploading ? 'pointer-events-none opacity-50' : ''}`}
                    data-testid="thumbnail-upload-card"
                  >
                    <div
                      class="ui:text-muted-foreground ui:hover:bg-accent/25 flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed text-xs transition-colors"
                    >
                      <ImagePlusIcon class="size-5" />
                      {$t('media_manager.thumbnails.upload_file')}
                    </div>
                  </FileDropZone.Trigger>
                {/if}
              </FileDropZone.Root>

              <button
                type="button"
                onclick={() => (isFrameDialogOpen = true)}
                disabled={isUploading}
                data-testid="thumbnail-select-from-video-card"
                class="ui:text-muted-foreground ui:focus-visible:ring-ring ui:hover:bg-accent/25 relative flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-md border border-dashed text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
              >
                {#if frameThumbnail}
                  <img src={frameThumbnail} alt="" class="absolute inset-0 h-full w-full object-cover opacity-40" />
                {/if}
                <span class="relative flex flex-col items-center gap-2">
                  {#if isProcessing}
                    <LoaderCircleIcon class="size-5 animate-spin" />
                  {:else}
                    <ImagesIcon class="size-5" />
                  {/if}
                  {$t('media_manager.thumbnails.select_from_video')}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    {/if}

    <Dialog.Footer class="ui:border-border -mx-6 border-t px-6 py-4">
      <Button variant="outline" onclick={() => (open = false)} disabled={isSaving}>
        {$t('media_manager.edit.cancel')}
      </Button>
      <Button onclick={save} loading={isSaving} disabled={!hasSelection || isUploading}>
        {$t('media_manager.thumbnails.save_selection')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

{#if asset}
  <ThumbnailFrameDialog
    bind:open={isFrameDialogOpen}
    {asset}
    {selectedUrl}
    {jobWatcher}
    onSelect={handleFrameSelected}
  />
{/if}
