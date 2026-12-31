<script lang="ts">
  import { getThumbnailSourceKey } from '@cio/utils/functions';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Progress } from '@cio/ui/base/progress';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import RefreshCcwIcon from '@lucide/svelte/icons/refresh-ccw';
  import ZapIcon from '@lucide/svelte/icons/zap';

  import ThumbnailCandidateImage from './thumbnail-candidate-image.svelte';
  import { processingLabel } from '$features/jobs';
  import type { ThumbnailJobWatcher } from '$features/media/api';
  import {
    THUMBNAIL_REGENERATE_ACCESS,
    getThumbnailRegenerateAccess,
    type OrganizationAsset
  } from '$features/media/utils';
  import { t } from '$lib/utils/functions/translations';
  import { canRegenerateVideoThumbnails } from '$lib/utils/store/org';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';

  interface Props {
    open?: boolean;
    asset: OrganizationAsset;
    selectedUrl: string | null;
    jobWatcher: ThumbnailJobWatcher;
    onSelect: (url: string, updatedAsset: OrganizationAsset) => void;
  }

  const SLOT_KEYS = ['start', 'middle', 'end'] as const;
  type Slot = (typeof SLOT_KEYS)[number];

  let { open = $bindable(false), asset, selectedUrl, jobWatcher, onSelect }: Props = $props();

  let draftUrl = $state<string | null>(null);

  const candidates = $derived((asset.thumbnailCandidates ?? []) as string[]);
  const hasSourceFile = $derived(getThumbnailSourceKey(asset) !== null);
  const regenerateAccess = $derived(getThumbnailRegenerateAccess(hasSourceFile, $canRegenerateVideoThumbnails));
  const canRegenerate = $derived(regenerateAccess === THUMBNAIL_REGENERATE_ACCESS.AVAILABLE);
  const isRegenerateLocked = $derived(regenerateAccess === THUMBNAIL_REGENERATE_ACCESS.LOCKED);
  const activeDraft = $derived(draftUrl !== null && candidates.includes(draftUrl) ? draftUrl : null);
  const hasDraft = $derived(activeDraft !== null);
  const isRegenerating = $derived(jobWatcher.isProcessing);
  const runningJob = $derived(isRegenerating ? jobWatcher.job : null);

  function slotForIndex(index: number): Slot {
    return SLOT_KEYS[Math.min(index, SLOT_KEYS.length - 1)];
  }

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      draftUrl = null;
      return;
    }

    draftUrl = selectedUrl && candidates.includes(selectedUrl) ? selectedUrl : null;
  }

  async function regenerate() {
    if (!canRegenerate) return;

    await jobWatcher.regenerate(asset.id);
  }

  function done() {
    if (!activeDraft) return;

    onSelect(activeDraft, asset);
    handleOpenChange(false);
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content class="w-[95%] max-w-2xl!">
    <Dialog.Header>
      <Dialog.Title>{$t('media_manager.thumbnails.frame_title')}</Dialog.Title>
    </Dialog.Header>

    <div class="space-y-3 p-1">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {#each SLOT_KEYS as slotKey, index (slotKey)}
          {@const url = candidates[index] ?? null}
          {@const isSelected = url !== null && url === activeDraft}
          {#if isRegenerating}
            <Skeleton class="aspect-video w-full rounded-md" />
          {:else if url}
            <button
              type="button"
              onclick={() => (draftUrl = url)}
              class={`ui:focus-visible:ring-ring relative aspect-video w-full overflow-hidden rounded-md border text-left transition focus-visible:ring-2 focus-visible:outline-none ${
                isSelected ? 'ring-primary border-primary ring-2' : 'hover:border-primary/50'
              }`}
              aria-pressed={isSelected}
            >
              <ThumbnailCandidateImage src={url} alt={$t(`media_manager.thumbnails.slot_${slotForIndex(index)}`)} />
            </button>
          {:else}
            <div
              class="ui:bg-muted/30 ui:text-muted-foreground flex aspect-video w-full items-center justify-center rounded-md border border-dashed text-xs"
            >
              {$t(`media_manager.thumbnails.slot_${slotForIndex(index)}`)}
            </div>
          {/if}
        {/each}
      </div>

      {#if isRegenerating}
        <div role="status" aria-live="polite" class="space-y-1.5">
          <Progress value={runningJob?.progressPercent ?? 0} max={100} />
          <p class="ui:text-muted-foreground text-xs">
            {runningJob
              ? processingLabel(runningJob.stage, runningJob.status)
              : $t('media_manager.thumbnails.generating_title')}
          </p>
        </div>
      {:else if jobWatcher.failureMessage}
        <p role="alert" class="ui:text-destructive text-xs">{jobWatcher.failureMessage}</p>
      {/if}

      {#if isRegenerateLocked}
        <p class="ui:text-muted-foreground text-xs">{$t('media_manager.thumbnails.regenerate_locked')}</p>
      {:else if candidates.length === 0 && !isRegenerating}
        <p class="ui:text-muted-foreground text-xs">
          {canRegenerate
            ? $t('media_manager.thumbnails.none_generated_warning')
            : $t('media_manager.thumbnails.none_generated_upload_only')}
        </p>
      {/if}
    </div>

    <Dialog.Footer class="sm:justify-between">
      {#if canRegenerate}
        <Button variant="secondary" size="sm" onclick={regenerate} disabled={isRegenerating} loading={isRegenerating}>
          <RefreshCcwIcon class="size-4" />
          {$t('media_manager.thumbnails.regenerate')}
        </Button>
      {:else if isRegenerateLocked}
        <div class="flex items-center gap-2">
          <Button variant="secondary" size="sm" disabled>
            <RefreshCcwIcon class="size-4" />
            {$t('media_manager.thumbnails.regenerate')}
          </Button>
          <Button variant="outline" size="sm" onclick={openUpgradeModal}>
            <ZapIcon class="size-4" />
            {$t('media_manager.thumbnails.regenerate_upgrade')}
          </Button>
        </div>
      {:else}
        <span></span>
      {/if}
      <div class="flex items-center gap-2">
        <Button variant="outline" size="sm" onclick={() => handleOpenChange(false)}>
          {$t('media_manager.edit.cancel')}
        </Button>
        <Button size="sm" onclick={done} disabled={!hasDraft}>
          {$t('media_manager.thumbnails.frame_done')}
        </Button>
      </div>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
