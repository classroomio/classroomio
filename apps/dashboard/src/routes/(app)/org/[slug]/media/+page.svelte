<script lang="ts">
  import * as Page from '@cio/ui/base/page';
  import { page } from '$app/state';
  import { VideoMakerButton } from '$features/lesson-video';
  import { clearVideoFormRequest, hasVideoMaker, isVideoFormRequested } from '$features/lesson-video/utils/video-maker';
  import { MediaPage, UploadMediaActions, VideoMakerDialog } from '$features/media';
  import { mediaApi } from '$features/media/api';
  import { t } from '$lib/utils/functions/translations';

  let { data } = $props();

  let videoMakerOpen = $state(false);
  let mediaPage = $state<ReturnType<typeof MediaPage>>();

  function openVideoMaker() {
    videoMakerOpen = true;
  }

  $effect(() => {
    if (!isVideoFormRequested(page.url)) return;

    openVideoMaker();
    void clearVideoFormRequest(page.url);
  });

  $effect(() => {
    mediaApi.assets = data.assets ?? [];
    mediaApi.storageSummary = data.storageSummary ?? null;
    mediaApi.pagination = data.pagination ?? null;
  });
</script>

<svelte:head>
  <title>{$t('media_manager.page_title')}</title>
</svelte:head>

<Page.Root class="w-full">
  <Page.Header>
    <Page.HeaderContent>
      <Page.Title>{$t('media_manager.heading')}</Page.Title>
      <Page.Subtitle>{$t('media_manager.page_subtitle')}</Page.Subtitle>
    </Page.HeaderContent>
    <Page.Action>
      {#if hasVideoMaker()}
        <VideoMakerButton onclick={openVideoMaker} testId="media-video-maker" />
      {/if}
      <UploadMediaActions onUploaded={() => mediaPage?.refreshMediaData()} />
    </Page.Action>
  </Page.Header>

  <Page.Body class="space-y-4">
    {#snippet child()}
      <MediaPage bind:this={mediaPage} />
    {/snippet}
  </Page.Body>
</Page.Root>

<VideoMakerDialog bind:open={videoMakerOpen} onCreated={(asset) => mediaPage?.openVideoStudio(asset)} />
