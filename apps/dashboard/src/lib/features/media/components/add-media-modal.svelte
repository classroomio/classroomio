<script lang="ts">
  import type { Component } from 'svelte';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Tabs from '@cio/ui/base/tabs';
  import { ListPanel, type ListPanelItem } from '@cio/ui/custom/list-panel';
  import ZapIcon from '@lucide/svelte/icons/zap';

  import { snackbar } from '$features/ui/snackbar/store';
  import { mediaApi, mediaUploadManager } from '$features/media/api';
  import {
    ADD_MEDIA_KIND_ICONS,
    ADD_MEDIA_KINDS,
    ADD_MEDIA_VIDEO_TABS,
    formatBytes,
    getMediaUploadExtensions,
    resolveMediaUploadSizeLimits
  } from '$features/media/utils';
  import type { AddMediaLinkProvider, MediaUploadKind } from '$features/media/utils';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';
  import { t } from '$lib/utils/functions/translations';
  import { isFreePlan } from '$lib/utils/store/org';

  import MediaLinkForm from './media-link-form.svelte';
  import MediaUploadPanel from './media-upload-panel.svelte';

  const LINK_PROVIDER_KEYWORDS: Record<MediaUploadKind, string[]> = {
    video: ['YouTube', 'Vimeo'],
    document: []
  };
  const LINK_PROVIDERS: AddMediaLinkProvider[] = ['youtube', 'vimeo', 'embed'];

  const deploymentLimits = getResolvedUploadLimits();
  const sizeLimits = resolveMediaUploadSizeLimits(deploymentLimits);

  let selectedKind = $state<string>('video');
  let videoTab = $state<string>('upload');

  const isOpen = $derived(mediaUploadManager.view === 'dialog');
  const internalBytes = $derived(mediaApi.storageSummary?.internalBytes);
  const kindItems = $derived<ListPanelItem[]>(
    ADD_MEDIA_KINDS.map((kind) => ({
      value: kind,
      label: $t(`media_manager.upload.add_media.${kind}.label`),
      description: $t(`media_manager.upload.add_media.${kind}.description`),
      icon: ADD_MEDIA_KIND_ICONS[kind],
      keywords: [...LINK_PROVIDER_KEYWORDS[kind], ...getMediaUploadExtensions(kind)]
    }))
  );
  const videoSubtitle = $derived(
    videoTab === 'upload'
      ? $t('media_manager.upload.add_media.video.description')
      : $t(`media_manager.upload.add_media.links.${videoTab}.subtitle`)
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

<Dialog.Root open={isOpen} onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="flex h-[min(90vh,46rem)] w-[calc(100%-2rem)] max-w-5xl! flex-col overflow-hidden"
    data-testid="media-upload-dialog"
  >
    <Dialog.Header>
      <Dialog.Title class="text-xl">{$t('media_manager.upload.add_media.title')}</Dialog.Title>
      <Dialog.Description class="sr-only">{$t('media_manager.upload.add_media.description')}</Dialog.Description>
    </Dialog.Header>

    <div class="min-h-0 flex-1 overflow-y-auto md:overflow-hidden">
      <ListPanel
        items={kindItems}
        bind:value={selectedKind}
        listLabel={$t('media_manager.upload.add_media.types_label')}
        searchPlaceholder={$t('media_manager.upload.add_media.search_placeholder')}
        emptyLabel={$t('media_manager.upload.add_media.no_results')}
        class="md:h-full"
        panel={kindPanel}
        footer={internalBytes == null ? undefined : storageFooter}
      />
    </div>
  </Dialog.Content>
</Dialog.Root>

{#snippet panelHeader(icon: Component, title: string, subtitle: string)}
  {@const Icon = icon}
  <div class="flex items-center gap-4">
    <span
      class="ui:bg-primary ui:text-primary-foreground flex size-12 shrink-0 items-center justify-center rounded-xl"
      aria-hidden="true"
    >
      <Icon class="custom size-6" />
    </span>
    <div class="min-w-0">
      <h3 class="text-lg font-semibold">{title}</h3>
      <p class="ui:text-muted-foreground text-sm">{subtitle}</p>
    </div>
  </div>
{/snippet}

{#snippet kindPanel(item: ListPanelItem)}
  {@const kind = item.value as MediaUploadKind}
  <div class="flex flex-col gap-5">
    {#if kind === 'video'}
      {@render panelHeader(ADD_MEDIA_KIND_ICONS.video, item.label, videoSubtitle)}

      <Tabs.Root bind:value={videoTab} class="gap-5">
        <Tabs.List class="h-auto flex-wrap justify-start">
          {#each ADD_MEDIA_VIDEO_TABS as tab (tab.value)}
            <Tabs.Trigger value={tab.value} class="flex-none px-3 py-1.5">
              {#if $isFreePlan && tab.value === 'upload'}
                <ZapIcon class="filled" />
              {:else}
                <tab.icon class={tab.iconClass} />
              {/if}
              {$t(tab.title)}
            </Tabs.Trigger>
          {/each}
        </Tabs.List>
        <Tabs.Content value="upload">
          <MediaUploadPanel kind="video" {sizeLimits} />
        </Tabs.Content>
        {#each LINK_PROVIDERS as provider (provider)}
          <Tabs.Content value={provider}>
            <MediaLinkForm {provider} onAdded={handleLinkAdded} />
          </Tabs.Content>
        {/each}
      </Tabs.Root>
    {:else}
      {@render panelHeader(ADD_MEDIA_KIND_ICONS.document, item.label, item.description ?? '')}
      <MediaUploadPanel kind="document" {sizeLimits} />
    {/if}
  </div>
{/snippet}

{#snippet storageFooter()}
  <p class="ui:text-muted-foreground text-xs">{$t('media_manager.upload.add_media.storage.label')}</p>
  <p class="text-sm font-semibold">
    {$t('media_manager.upload.add_media.storage.used', { size: formatBytes(internalBytes) })}
  </p>
{/snippet}
