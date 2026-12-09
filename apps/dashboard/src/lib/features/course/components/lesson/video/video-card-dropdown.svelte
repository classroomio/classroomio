<script lang="ts">
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import CaptionsIcon from '@lucide/svelte/icons/captions';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import EyeIcon from '@lucide/svelte/icons/eye';
  import InfoIcon from '@lucide/svelte/icons/info';
  import LockIcon from '@lucide/svelte/icons/lock';
  import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
  import ImageIcon from '@lucide/svelte/icons/image';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import SparklesIcon from '@lucide/svelte/icons/sparkles';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { TAssetUpdate } from '@cio/utils/validation/assets';
  import { libraryAssetCache, mediaApi } from '$features/media/api';
  import { EditAssetDialog, ManageThumbnailsDialog } from '$features/media/components';
  import type { OrganizationAsset } from '$features/media/utils';
  import { JobPoller, jobsApi, type MediaJobEnvelope } from '$features/jobs';
  import { sidePanel } from '$features/side-panel';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPath, isOrgAdmin } from '$lib/utils/store/org';
  import { transcriptionApi } from '$features/settings/api/transcription.svelte';
  import { BuyTranscriptionMinutesDialog } from '$features/settings/components/video';
  import { onDestroy, onMount } from 'svelte';
  import {
    canGenerateHls1080,
    getHls1080Status,
    getVideoDisplayTitle,
    getVideoDurationSeconds,
    getVideoMetadata,
    isHlsUploadVideo,
    hasHls1080Rendition,
    type LessonVideo
  } from './video-card-utils';
  import { encodeAndUploadHls1080 } from './hls-encoder';
  import { getHls1080FailureMessageKey, getHls1080StatusAfterFailure } from './hls-1080-failure';
  import { lessonVideoBus } from './lesson-video-bus.svelte';
  import { TRANSCRIPT_PANEL_ID } from './transcript-panel-definition';
  import { getFailedRunSnackbarKey, getTranscriptionMenuState } from './transcription-state';
  import TranscribeConfirmDialog from './transcribe-confirm-dialog.svelte';

  interface Props {
    video: LessonVideo;
    onRemove?: () => void;
    /** Receives the asset the metadata belongs to, which can differ from `video` once the video is replaced. */
    onHlsMetadataUpdated?: (metadata: Record<string, unknown>, sourceAssetId: string) => void;
    onTranscribingChange?: (value: boolean) => void;
    /** `inline` aligns with the title row (YouTube-style). `corner` is top-right overlay on the nearest `relative` ancestor. */
    menuPlacement?: 'inline' | 'corner';
  }

  let { video, onRemove, onHlsMetadataUpdated, onTranscribingChange, menuPlacement = 'inline' }: Props = $props();

  let manageThumbsOpen = $state(false);
  let manageThumbsAsset = $state<OrganizationAsset | null>(null);
  let isLoadingAsset = $state(false);
  let editOpen = $state(false);
  let editAsset = $state<OrganizationAsset | null>(null);
  let isSavingAsset = $state(false);
  let dropdownOpen = $state(false);

  let isTranscribing = $state(false);
  let hasTranscript = $state(false);
  let hasCheckedTranscript = $state(false);
  let activePoller: JobPoller<MediaJobEnvelope> | null = null;

  function setIsTranscribing(value: boolean) {
    isTranscribing = value;
    onTranscribingChange?.(value);
  }
  let confirmTranscribeOpen = $state(false);
  let buyMinutesOpen = $state(false);
  let isGenerating1080 = $state(false);
  let sourceFileInput: HTMLInputElement | undefined = $state();

  const assetId = $derived((video as LessonVideo & { assetId?: string }).assetId ?? null);

  const canGenerateTranscript = $derived((video.type === 'upload' || video.type === 'youtube') && !!assetId);
  const canViewTranscript = $derived((video.type === 'upload' || video.type === 'youtube') && !!assetId);
  const isLinkedVideo = $derived(video.type === 'youtube');
  const transcriptionState = $derived(
    getTranscriptionMenuState({
      canTranscribe: canGenerateTranscript,
      isLinkedVideo,
      isTranscribing,
      hasTranscript,
      durationSeconds: getVideoDurationSeconds(video),
      summary: transcriptionApi.summaryOrgId === $currentOrg.id ? transcriptionApi.summary : null
    })
  );
  const confirmMinutes = $derived(
    transcriptionState.kind === 'ready' || transcriptionState.kind === 'transcribed'
      ? { needed: transcriptionState.neededMinutes, left: transcriptionState.minutesLeft }
      : { needed: null, left: null }
  );
  const videoSettingsPath = $derived(`${$currentOrgPath}/settings/video`);
  const canManageThumbnails = $derived(video.type === 'upload' && !!assetId);
  const canEditAsset = $derived(!!assetId);
  const hls1080Status = $derived(getHls1080Status(video));
  const showGenerate1080 = $derived(canGenerateHls1080(video) && !isGenerating1080);
  const show1080Ready = $derived(hls1080Status === 'ready');
  const show1080Unavailable = $derived(
    isHlsUploadVideo(video) && !hasHls1080Rendition(video) && !isGenerating1080 && hls1080Status === 'unavailable'
  );
  const hasMenuItems = $derived(
    canEditAsset ||
      canManageThumbnails ||
      canGenerateTranscript ||
      showGenerate1080 ||
      isGenerating1080 ||
      show1080Ready ||
      show1080Unavailable ||
      !!onRemove
  );

  onMount(() => {
    if (canGenerateTranscript) {
      void ensureTranscriptChecked();
    }

    if (canGenerateTranscript && !isLinkedVideo && $currentOrg.id) {
      void transcriptionApi.ensureSummary($currentOrg.id);
    }
  });

  onDestroy(() => {
    activePoller?.stop();
  });

  async function ensureTranscriptChecked() {
    if (hasCheckedTranscript || !assetId) return;

    hasCheckedTranscript = true;

    const [transcriptData, runs] = await Promise.all([
      mediaApi.getAssetTranscript(assetId),
      jobsApi.getMediaJobsForAsset(assetId)
    ]);

    hasTranscript = !!transcriptData?.segments?.length;

    const latest = runs?.[0];
    if (
      latest &&
      (video.type === 'youtube' || latest.job.transcriptionPlanned) &&
      (latest.job.status === 'queued' || latest.job.status === 'running')
    ) {
      setIsTranscribing(true);
      void startTranscriptionPoll(assetId);
    }
  }

  async function ensureHlsMetadataChecked() {
    const sourceAssetId = assetId;
    if (!sourceAssetId || !isHlsUploadVideo(video)) return;

    const metadata = getVideoMetadata(video);
    if (metadata.sourceHeight != null) return;

    const asset = await mediaApi.refreshAsset(sourceAssetId);
    if (!asset?.metadata || typeof asset.metadata !== 'object' || Array.isArray(asset.metadata)) return;

    const assetMetadata = asset.metadata as Record<string, unknown>;
    onHlsMetadataUpdated?.(
      {
        ...(typeof assetMetadata.sourceWidth === 'number' ? { sourceWidth: assetMetadata.sourceWidth } : {}),
        ...(typeof assetMetadata.sourceHeight === 'number' ? { sourceHeight: assetMetadata.sourceHeight } : {}),
        ...(Array.isArray(assetMetadata.hlsRenditions) ? { hlsRenditions: assetMetadata.hlsRenditions } : {}),
        ...(typeof assetMetadata.hls1080Status === 'string' ? { hls1080Status: assetMetadata.hls1080Status } : {})
      },
      sourceAssetId
    );
  }

  /** A caption job completes even when its result is `unavailable` or `skipped`, so completion is not proof of a transcript. */
  async function confirmTranscriptAfterJob(afterAssetId: string) {
    const data = await mediaApi.getAssetTranscript(afterAssetId);
    hasTranscript = !!data?.segments?.length;

    if (hasTranscript) {
      snackbar.success('snackbar.media_manager.transcription_completed');
      return;
    }

    snackbar.error('snackbar.media_manager.transcript_unavailable');
  }

  async function startTranscriptionPoll(afterAssetId: string) {
    activePoller?.stop();
    activePoller = null;

    const runs = await jobsApi.getMediaJobsForAsset(afterAssetId);
    const latest = runs?.[0];

    if (!latest || (video.type !== 'youtube' && !latest.job.transcriptionPlanned)) {
      setIsTranscribing(false);

      return;
    }

    if (latest.job.status === 'completed') {
      setIsTranscribing(false);
      refreshSummaryAfterJob();
      await confirmTranscriptAfterJob(afterAssetId);

      return;
    }

    if (latest.job.status === 'failed' || latest.job.status === 'canceled') {
      setIsTranscribing(false);
      refreshSummaryAfterJob();
      notifyFailedRun(latest.job);

      return;
    }

    activePoller = new JobPoller<MediaJobEnvelope>({
      fetch: () => jobsApi.getMediaJob(latest.job.id),
      onUpdate: (envelope) => {
        if (envelope.job.status === 'completed') {
          activePoller?.stop();
          activePoller = null;
          setIsTranscribing(false);
          refreshSummaryAfterJob();
          void confirmTranscriptAfterJob(afterAssetId);
        }

        if (envelope.job.status === 'failed' || envelope.job.status === 'canceled') {
          activePoller?.stop();
          activePoller = null;
          setIsTranscribing(false);
          refreshSummaryAfterJob();
          notifyFailedRun(envelope.job);
        }
      }
    });
    activePoller.start();
  }

  function notifyFailedRun(job: { status: string; error: { code: string } | null }) {
    const key = getFailedRunSnackbarKey(job);
    if (key) snackbar.error(key);
  }

  /** A finished run releases the minutes it was holding, so the menu must read the balance again. */
  function refreshSummaryAfterJob() {
    if (isLinkedVideo || !$currentOrg.id) return;

    void transcriptionApi.fetchSummary($currentOrg.id);
  }

  async function handleGenerateTranscript() {
    if (!assetId) return;

    const ok = await mediaApi.generateTranscript(assetId);

    if (!isLinkedVideo && $currentOrg.id) {
      void transcriptionApi.fetchSummary($currentOrg.id);
    }

    if (ok) {
      setIsTranscribing(true);
      await startTranscriptionPoll(assetId);
      return;
    }

    hasCheckedTranscript = false;
    await ensureTranscriptChecked();
  }

  async function handleViewTranscript() {
    if (!assetId) return;

    if (!lessonVideoBus.transcriptSources.has(assetId)) {
      lessonVideoBus.registerTranscriptSource({
        assetId,
        videoIndex: 0,
        transcript: null,
        transcriptLoading: true,
        currentTimeSeconds: 0,
        seek: () => {}
      });
    }

    lessonVideoBus.selectTranscriptSource(assetId);
    lessonVideoBus.updateTranscriptSource(assetId, { transcriptLoading: true });
    sidePanel.open(TRANSCRIPT_PANEL_ID);

    try {
      const data = await mediaApi.getAssetTranscript(assetId);
      lessonVideoBus.updateTranscriptSource(assetId, { transcript: data, transcriptLoading: false });
      hasTranscript = !!data?.segments?.length;
    } catch {
      lessonVideoBus.updateTranscriptSource(assetId, { transcriptLoading: false });
    }
  }

  async function handleManageThumbnails() {
    if (!assetId || isLoadingAsset) return;

    // Close the dropdown immediately so the user doesn't see it floating
    // behind the dialog during the asset refresh round-trip.
    dropdownOpen = false;

    isLoadingAsset = true;
    try {
      const asset = await mediaApi.refreshAsset(assetId);
      if (!asset) {
        snackbar.error('snackbar.media_manager.list_failed');
        return;
      }

      manageThumbsAsset = asset;
      manageThumbsOpen = true;
    } finally {
      isLoadingAsset = false;
    }
  }

  async function handleEditAsset() {
    if (!assetId || isLoadingAsset) return;

    dropdownOpen = false;

    isLoadingAsset = true;
    try {
      const asset = await libraryAssetCache.load(assetId);
      if (!asset) {
        snackbar.error('snackbar.media_manager.list_failed');
        return;
      }

      editAsset = asset;
      editOpen = true;
    } finally {
      isLoadingAsset = false;
    }
  }

  async function saveEditedAsset(fields: TAssetUpdate) {
    if (!editAsset) return;

    isSavingAsset = true;
    try {
      const updated = await mediaApi.updateAsset(editAsset.id, fields);
      if (!updated) return;

      libraryAssetCache.set(updated);
      editAsset = updated;
      editOpen = false;
      snackbar.success('snackbar.media_manager.update_success');
    } finally {
      isSavingAsset = false;
    }
  }

  function handleThumbnailSaved(asset: OrganizationAsset) {
    manageThumbsAsset = asset;
    libraryAssetCache.set(asset);
  }

  function handleGenerate1080Click() {
    if (!assetId || isGenerating1080) return;

    dropdownOpen = false;
    sourceFileInput?.click();
  }

  async function handleSourceFileSelected(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const selectedFile = input.files?.[0];
    input.value = '';

    const sourceAssetId = assetId;
    if (!selectedFile || !sourceAssetId) return;

    const statusBeforeRun = getVideoMetadata(video).hls1080Status;
    let sourceAccepted = false;
    isGenerating1080 = true;

    try {
      const result = await encodeAndUploadHls1080({
        file: selectedFile,
        assetId: sourceAssetId,
        onSourceAccepted: () => {
          sourceAccepted = true;
          onHlsMetadataUpdated?.({ hls1080Status: 'generating' }, sourceAssetId);
        }
      });

      onHlsMetadataUpdated?.(
        {
          hlsRenditions: result.hlsRenditions,
          hls1080Status: result.hls1080Status
        },
        sourceAssetId
      );
      snackbar.success('snackbar.lesson_video.generate_1080_completed');
    } catch (error) {
      console.error('Failed to generate 1080p rendition', error);
      const statusAfterFailure = getHls1080StatusAfterFailure(error, { sourceAccepted, statusBeforeRun });
      if (statusAfterFailure) {
        onHlsMetadataUpdated?.({ hls1080Status: statusAfterFailure }, sourceAssetId);
      }

      snackbar.error(getHls1080FailureMessageKey(error));
    } finally {
      isGenerating1080 = false;
    }
  }

  function openVideoSettings() {
    dropdownOpen = false;
    void goto(resolve(videoSettingsPath));
  }

  function openBuyMinutes() {
    dropdownOpen = false;
    buyMinutesOpen = true;
  }

  function openTranscribeConfirm() {
    dropdownOpen = false;

    if (isLinkedVideo) {
      void handleGenerateTranscript();
      return;
    }

    confirmTranscribeOpen = true;
  }

  function transcriptionItemLabel(neededMinutes: number | null, isRetranscribe: boolean) {
    const key = isRetranscribe ? 'retranscribe' : 'generate';

    if (neededMinutes === null) {
      return t.get(`course.navItem.lessons.materials.tabs.video.transcription.${key}`);
    }

    return t.get(`course.navItem.lessons.materials.tabs.video.transcription.${key}_minutes`, {
      minutes: neededMinutes
    });
  }

  const generate1080Label = $derived(
    isGenerating1080
      ? t.get('course.navItem.lessons.materials.tabs.video.generate_1080_in_progress')
      : t.get('course.navItem.lessons.materials.tabs.video.generate_1080')
  );
</script>

<input
  bind:this={sourceFileInput}
  type="file"
  accept="video/*"
  class="hidden"
  onchange={(event) => {
    void handleSourceFileSelected(event);
  }}
/>

{#if menuPlacement === 'inline' && (transcriptionState.kind === 'off' || transcriptionState.kind === 'exhausted')}
  <Tooltip.Root>
    <Tooltip.Trigger
      class="ui:bg-muted ui:text-muted-foreground shrink-0 rounded-full px-2 py-0.5 text-xs whitespace-nowrap"
      data-testid="lesson-video-transcription-chip"
    >
      {transcriptionState.kind === 'off'
        ? $t('course.navItem.lessons.materials.tabs.video.transcription.chip_off')
        : $t('course.navItem.lessons.materials.tabs.video.transcription.chip_exhausted')}
    </Tooltip.Trigger>
    <Tooltip.Content side="top" sideOffset={4}>
      {transcriptionState.kind === 'off'
        ? $t('course.navItem.lessons.materials.tabs.video.transcription.chip_off_tooltip')
        : $t('course.navItem.lessons.materials.tabs.video.transcription.chip_exhausted_tooltip', {
            minutes: transcriptionState.neededMinutes,
            left: transcriptionState.minutesLeft
          })}
    </Tooltip.Content>
  </Tooltip.Root>
{/if}

{#if hasMenuItems}
  <DropdownMenu.Root
    bind:open={dropdownOpen}
    onOpenChange={(open) => {
      if (!open) return;

      if (canGenerateTranscript) {
        void ensureTranscriptChecked();
      }

      if (isHlsUploadVideo(video)) {
        void ensureHlsMetadataChecked();
      }
    }}
  >
    <DropdownMenu.Trigger
      class={menuPlacement === 'corner'
        ? 'absolute top-2 right-2 z-40 flex items-center justify-center opacity-0 transition-all delay-150 duration-200 ease-in-out group-hover:opacity-100 data-[state=open]:opacity-100'
        : '-mt-0.5 -mr-1 flex shrink-0 items-center justify-center opacity-100 data-[state=open]:opacity-100'}
      aria-label={$t('course.navItem.lessons.materials.tabs.video.simple_card.menu_aria')}
      onclick={(e) => e.stopPropagation()}
    >
      <IconButton variant="ghost">
        <EllipsisVerticalIcon size={16} />
      </IconButton>
    </DropdownMenu.Trigger>
    <DropdownMenu.Content align="end">
      {#if canEditAsset}
        <DropdownMenu.Item
          disabled={isLoadingAsset}
          data-testid="lesson-video-edit"
          onclick={() => {
            void handleEditAsset();
          }}
        >
          <span class="flex items-center gap-2">
            <PencilIcon size={14} />
            {$t('media_manager.actions.edit')}
          </span>
        </DropdownMenu.Item>
      {/if}
      {#if canManageThumbnails}
        <DropdownMenu.Item
          disabled={isLoadingAsset}
          onclick={() => {
            void handleManageThumbnails();
          }}
        >
          <span class="flex items-center gap-2">
            <ImageIcon size={14} />
            {$t('media_manager.actions.manage_thumbnails')}
          </span>
        </DropdownMenu.Item>
      {/if}
      {#if showGenerate1080}
        <DropdownMenu.Item disabled={isGenerating1080} onclick={handleGenerate1080Click}>
          <span class="flex items-center gap-2">
            <SparklesIcon size={14} />
            {generate1080Label}
          </span>
        </DropdownMenu.Item>
      {/if}
      {#if isGenerating1080}
        <DropdownMenu.Item disabled>
          <span class="flex items-center gap-2">
            <SparklesIcon size={14} />
            {$t('course.navItem.lessons.materials.tabs.video.generate_1080_in_progress')}
          </span>
        </DropdownMenu.Item>
      {/if}
      {#if show1080Ready}
        <DropdownMenu.Item disabled>
          <span class="flex items-center gap-2">
            <SparklesIcon size={14} />
            {$t('course.navItem.lessons.materials.tabs.video.generate_1080_ready')}
          </span>
        </DropdownMenu.Item>
      {/if}
      {#if show1080Unavailable}
        <DropdownMenu.Item disabled>
          <span class="flex items-center gap-2">
            <SparklesIcon size={14} />
            {$t('course.navItem.lessons.materials.tabs.video.generate_1080_unavailable')}
          </span>
        </DropdownMenu.Item>
      {/if}
      {#if transcriptionState.kind === 'transcribing'}
        <DropdownMenu.Item disabled>
          <span class="flex items-center gap-2">
            <CaptionsIcon size={14} />
            {$t('course.navItem.lessons.materials.tabs.video.transcript_in_progress')}
          </span>
        </DropdownMenu.Item>
      {:else if transcriptionState.kind === 'off'}
        <DropdownMenu.Item
          disabled={!$isOrgAdmin}
          data-testid="lesson-video-transcription-off"
          onclick={openVideoSettings}
        >
          <Tooltip.Root>
            <Tooltip.Trigger class="flex w-full items-center gap-3 text-left">
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="flex items-center gap-2">
                  <LockIcon size={14} />
                  {$t('course.navItem.lessons.materials.tabs.video.transcription.generate')}
                </span>
                <span class="ui:text-muted-foreground pl-6 text-xs">
                  {$isOrgAdmin
                    ? $t('course.navItem.lessons.materials.tabs.video.transcription.turn_on')
                    : $t('course.navItem.lessons.materials.tabs.video.transcription.ask_admin_turn_on')}
                </span>
              </span>
              <InfoIcon size={14} class="ui:text-muted-foreground shrink-0" />
            </Tooltip.Trigger>
            <Tooltip.Content side="right" sideOffset={8} class="max-w-64">
              {$t('course.navItem.lessons.materials.tabs.video.transcription.off_tooltip')}
            </Tooltip.Content>
          </Tooltip.Root>
        </DropdownMenu.Item>
      {:else if transcriptionState.kind === 'exhausted'}
        <DropdownMenu.Item
          disabled={!$isOrgAdmin}
          data-testid="lesson-video-transcription-exhausted"
          onclick={openBuyMinutes}
        >
          <span class="flex flex-col gap-0.5">
            <span class="flex items-center gap-2">
              <CaptionsIcon size={14} />
              {$t('course.navItem.lessons.materials.tabs.video.transcription.needs_minutes', {
                minutes: transcriptionState.neededMinutes
              })}
            </span>
            <span class="ui:text-muted-foreground pl-6 text-xs">
              {$isOrgAdmin
                ? $t('course.navItem.lessons.materials.tabs.video.transcription.buy_minutes')
                : $t('course.navItem.lessons.materials.tabs.video.transcription.ask_admin_buy')}
            </span>
          </span>
        </DropdownMenu.Item>
      {:else if transcriptionState.kind === 'ready'}
        <DropdownMenu.Item data-testid="lesson-video-transcribe" onclick={openTranscribeConfirm}>
          <span class="flex items-center gap-2">
            <CaptionsIcon size={14} />
            {transcriptionItemLabel(transcriptionState.neededMinutes, false)}
          </span>
        </DropdownMenu.Item>
      {:else if transcriptionState.kind === 'transcribed' && !isLinkedVideo}
        <DropdownMenu.Item data-testid="lesson-video-retranscribe" onclick={openTranscribeConfirm}>
          <span class="flex items-center gap-2">
            <RefreshCwIcon size={14} />
            {transcriptionItemLabel(transcriptionState.neededMinutes, true)}
          </span>
        </DropdownMenu.Item>
      {/if}
      {#if canViewTranscript && hasTranscript}
        <DropdownMenu.Item
          onclick={() => {
            void handleViewTranscript();
          }}
        >
          <span class="flex items-center gap-2">
            <EyeIcon size={14} />
            {$t('course.navItem.lessons.materials.tabs.video.view_transcript')}
          </span>
        </DropdownMenu.Item>
      {/if}
      {#if onRemove}
        <DropdownMenu.Item class="text-red-600" onclick={onRemove}>
          <span class="flex items-center gap-2">
            <Trash2Icon size={14} />
            {$t('course.navItem.lessons.materials.tabs.video.remove_video')}
          </span>
        </DropdownMenu.Item>
      {/if}
    </DropdownMenu.Content>
  </DropdownMenu.Root>
{/if}

<TranscribeConfirmDialog
  bind:open={confirmTranscribeOpen}
  videoTitle={getVideoDisplayTitle(video, 0)}
  neededMinutes={confirmMinutes.needed}
  minutesLeft={confirmMinutes.left}
  isRetranscribe={transcriptionState.kind === 'transcribed'}
  onConfirm={() => void handleGenerateTranscript()}
/>

<BuyTranscriptionMinutesDialog bind:open={buyMinutesOpen} />

<EditAssetDialog
  bind:open={editOpen}
  asset={editAsset}
  isSaving={isSavingAsset}
  showStatus={false}
  onSave={saveEditedAsset}
/>

<ManageThumbnailsDialog
  bind:open={manageThumbsOpen}
  asset={manageThumbsAsset}
  onThumbnailSaved={handleThumbnailSaved}
/>
