<script lang="ts">
  import { Progress } from '@cio/ui/base/progress';
  import { formatStorageBytes, usagePercent } from '@cio/utils/plans';
  import { ListPanel, type ListPanelItem } from '@cio/ui/custom/list-panel';
  import { MediaModal, MediaPanelHeader } from '@cio/ui/custom/media-modal';

  import { snackbar } from '$features/ui/snackbar/store';
  import { mediaApi, mediaUploadManager } from '$features/media/api';
  import { ADD_MEDIA_KIND_ICONS, ADD_MEDIA_KINDS, resolveMediaUploadSizeLimits } from '$features/media/utils';
  import type { MediaUploadKind } from '$features/media/utils';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgLimits } from '$lib/utils/store/org';

  import MediaUploadPanel from './media-upload-panel.svelte';
  import MediaVideoPanel from './media-video-panel.svelte';

  const deploymentLimits = getResolvedUploadLimits();
  const sizeLimits = resolveMediaUploadSizeLimits(deploymentLimits);

  let selectedKind = $state<string>('video');

  const isOpen = $derived(mediaUploadManager.view === 'dialog');
  const storageUsage = $derived($currentOrgLimits.storageBytes);
  const usedBytes = $derived(storageUsage?.used ?? mediaApi.storageSummary?.internalBytes);
  const kindItems = $derived<ListPanelItem[]>(
    ADD_MEDIA_KINDS.map((kind) => ({
      value: kind,
      label: $t(`media_manager.upload.add_media.${kind}.label`),
      description: $t(`media_manager.upload.add_media.${kind}.description`),
      icon: ADD_MEDIA_KIND_ICONS[kind]
    }))
  );
  const storageLimit = $derived(storageUsage?.limit ?? 0);
  const storagePercent = $derived(usagePercent(usedBytes ?? 0, storageLimit));

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) return;

    mediaUploadManager.closeDialog();
  }

  function handleLinkAdded(isFormOpen: boolean) {
    snackbar.success('snackbar.media_manager.video_added');
    mediaUploadManager.recordAddedLink();

    if (isFormOpen) mediaUploadManager.closeDialog();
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
    footer={usedBytes == null ? undefined : storageFooter}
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
    {#if storageLimit > 0}
      <p class="ui:text-muted-foreground text-[11px] tabular-nums">
        {$t('media_manager.upload.add_media.storage.limit', {
          percent: storagePercent,
          limit: formatStorageBytes(storageLimit)
        })}
      </p>
    {/if}
  </div>
  {#if storageLimit > 0}
    <Progress
      value={storagePercent}
      class="mt-2 h-1.5"
      aria-label={$t('media_manager.upload.add_media.storage.label')}
      data-testid="media-storage-bar"
    />
  {/if}
  <p class="mt-2 text-sm font-semibold">
    {$t('media_manager.upload.add_media.storage.used', { size: formatStorageBytes(usedBytes ?? 0) })}
  </p>
{/snippet}
