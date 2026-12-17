<script lang="ts">
  import { getThumbnailSourceKey } from '@cio/utils/functions';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import RefreshCcwIcon from '@lucide/svelte/icons/refresh-ccw';

  import ThumbnailCandidateImage from './thumbnail-candidate-image.svelte';
  import { mediaApi } from '$features/media/api';
  import type { OrganizationAsset } from '$features/media/utils';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    open?: boolean;
    asset: OrganizationAsset;
    selectedUrl: string | null;
    onSelect: (url: string, updatedAsset: OrganizationAsset) => void;
  }

  const REGEN_POLL_INTERVAL_MS = 2000;
  const REGEN_POLL_TIMEOUT_MS = 60_000;
  const SLOT_KEYS = ['start', 'middle', 'end'] as const;
  type Slot = (typeof SLOT_KEYS)[number];

  let { open = $bindable(false), asset, selectedUrl, onSelect }: Props = $props();

  let frameAsset = $state<OrganizationAsset>(asset);
  let draftUrl = $state<string | null>(null);
  let isRegenerating = $state(false);

  const candidates = $derived((frameAsset.thumbnailCandidates ?? []) as string[]);
  const canRegenerate = $derived(getThumbnailSourceKey(frameAsset) !== null);
  const hasDraft = $derived(draftUrl !== null);

  function slotForIndex(index: number): Slot {
    return SLOT_KEYS[Math.min(index, SLOT_KEYS.length - 1)];
  }

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      draftUrl = null;
      isRegenerating = false;
      return;
    }

    frameAsset = asset;
    draftUrl = selectedUrl && candidates.includes(selectedUrl) ? selectedUrl : null;
  }

  async function pollUntilRegenComplete(assetId: string) {
    const deadline = Date.now() + REGEN_POLL_TIMEOUT_MS;
    const initialCandidates = candidates.slice().sort().join('|');

    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, REGEN_POLL_INTERVAL_MS));
      const next = await mediaApi.refreshAsset(assetId);
      if (!next) continue;

      const nextCandidates = ((next.thumbnailCandidates ?? []) as string[]).slice().sort().join('|');
      if (nextCandidates && nextCandidates !== initialCandidates) {
        frameAsset = next;
        draftUrl = null;
        return;
      }
    }
  }

  async function regenerate() {
    if (isRegenerating) return;

    isRegenerating = true;
    try {
      const jobId = await mediaApi.regenerateThumbnails(frameAsset.id);
      if (!jobId) return;

      await pollUntilRegenComplete(frameAsset.id);
    } finally {
      isRegenerating = false;
    }
  }

  function done() {
    if (!draftUrl) return;

    onSelect(draftUrl, frameAsset);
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
          {@const isSelected = url !== null && url === draftUrl}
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

      {#if candidates.length === 0 && !isRegenerating}
        <p class="ui:text-muted-foreground text-xs">
          {canRegenerate
            ? $t('media_manager.thumbnails.none_generated_warning')
            : $t('media_manager.thumbnails.none_generated_upload_only')}
        </p>
      {/if}
    </div>

    <Dialog.Footer class="sm:justify-between">
      {#if canRegenerate}
        <Button variant="secondary" size="sm" onclick={regenerate} loading={isRegenerating}>
          <RefreshCcwIcon class="size-4" />
          {$t('media_manager.thumbnails.regenerate')}
        </Button>
      {:else}
        <span></span>
      {/if}
      <div class="flex items-center gap-2">
        <Button variant="outline" size="sm" onclick={() => handleOpenChange(false)} disabled={isRegenerating}>
          {$t('media_manager.edit.cancel')}
        </Button>
        <Button size="sm" onclick={done} disabled={!hasDraft || isRegenerating}>
          {$t('media_manager.thumbnails.frame_done')}
        </Button>
      </div>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
