<script lang="ts">
  import { Progress } from '@cio/ui/base/progress';
  import { ListPanel, type ListPanelItem } from '@cio/ui/custom/list-panel';
  import { MediaModal, MediaPanelHeader } from '@cio/ui/custom/media-modal';

  import { snackbar } from '$features/ui/snackbar/store';
  import { mediaApi, mediaUploadManager } from '$features/media/api';
  import {
    ADD_MEDIA_KIND_ICONS,
    ADD_MEDIA_KINDS,
    ADD_MEDIA_STORAGE_LIMIT_BYTES,
    ADD_MEDIA_STORAGE_LIMIT_GB,
    formatBytes,
    getStorageUsagePercent,
    resolveMediaUploadSizeLimits
  } from '$features/media/utils';
  import type { MediaUploadKind } from '$features/media/utils';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';
  import { locale, t } from '$lib/utils/functions/translations';

  import MediaUploadPanel from './media-upload-panel.svelte';
  import MediaVideoPanel from './media-video-panel.svelte';

  const deploymentLimits = getResolvedUploadLimits();
  const sizeLimits = resolveMediaUploadSizeLimits(deploymentLimits);

  let selectedKind = $state<string>('video');

  const isOpen = $derived(mediaUploadManager.view === 'dialog');
  const internalBytes = $derived(mediaApi.storageSummary?.internalBytes);
  const kindItems = $derived<ListPanelItem[]>(
    ADD_MEDIA_KINDS.map((kind) => ({
      value: kind,
      label: $t(`media_manager.upload.add_media.${kind}.label`),
      description: $t(`media_manager.upload.add_media.${kind}.description`),
      icon: ADD_MEDIA_KIND_ICONS[kind]
    }))
  );
  const storagePercent = $derived(getStorageUsagePercent(internalBytes ?? 0, ADD_MEDIA_STORAGE_LIMIT_BYTES));
  const storagePercentLabel = $derived(
    new Intl.NumberFormat($locale || 'en', { maximumFractionDigits: 1 }).format(storagePercent)
  );
  const storageLimitLabel = $derived(
    new Intl.NumberFormat($locale || 'en', { style: 'unit', unit: 'gigabyte', unitDisplay: 'short' }).format(
      ADD_MEDIA_STORAGE_LIMIT_GB
    )
  );
  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) return;

    mediaUploadManager.closeDialog();
  }

  function handleLinkAdded() {
    snackbar.success('snackbar.media_manager.video_added');
    mediaUploadManager.recordAddedLink();
    mediaUploadManager.closeDialog();
  }
</script>

<MediaModal
  open={isOpen}
  wide
  title={$t('media_manager.upload.add_media.title')}
  description={$t('media_manager.upload.add_media.description')}
  testId="media-upload-dialog"
  onOpenChange={handleOpenChange}
>
  <ListPanel
    items={kindItems}
    bind:value={selectedKind}
    listLabel={$t('media_manager.upload.add_media.types_label')}
    class="md:h-full"
    panel={kindPanel}
    footer={internalBytes == null ? undefined : storageFooter}
  />
</MediaModal>

{#snippet kindPanel(item: ListPanelItem)}
  {@const kind = item.value as MediaUploadKind}
  <div class="flex flex-col gap-5">
    {#if kind === 'video'}
      <MediaVideoPanel title={item.label} onLinkAdded={handleLinkAdded}>
        {#snippet upload()}
          <MediaUploadPanel kind="video" {sizeLimits} />
        {/snippet}
      </MediaVideoPanel>
    {:else}
      <MediaPanelHeader title={item.label} subtitle={item.description} />
      <MediaUploadPanel {kind} {sizeLimits} />
    {/if}
  </div>
{/snippet}

{#snippet storageFooter()}
  <div class="flex items-baseline justify-between gap-2">
    <p class="ui:text-muted-foreground text-xs">{$t('media_manager.upload.add_media.storage.label')}</p>
    <p class="ui:text-muted-foreground text-[11px] tabular-nums">
      {$t('media_manager.upload.add_media.storage.limit', {
        percent: storagePercentLabel,
        limit: storageLimitLabel
      })}
    </p>
  </div>
  <Progress
    value={storagePercent}
    class="mt-2 h-1.5"
    aria-label={$t('media_manager.upload.add_media.storage.label')}
    data-testid="media-storage-bar"
  />
  <p class="mt-2 text-sm font-semibold">
    {$t('media_manager.upload.add_media.storage.used', { size: formatBytes(internalBytes) })}
  </p>
{/snippet}
