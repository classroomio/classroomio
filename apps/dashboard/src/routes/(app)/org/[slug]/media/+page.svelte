<script lang="ts">
  import * as Page from '@cio/ui/base/page';
  import { env } from '$env/dynamic/public';
  import { Button } from '@cio/ui/base/button';
  import SquarePlayIcon from '@lucide/svelte/icons/square-play';
  import { MediaPage, UploadMediaActions, VideoMakerDialog } from '$features/media';
  import { mediaApi } from '$features/media/api';
  import { t } from '$lib/utils/functions/translations';

  let { data } = $props();

  /** The page's CSP lets the player load only when its origin is set, so without one there is no Video Maker. */
  const hasVideoMaker = Boolean(env.PUBLIC_LESSON_VIDEO_PLAYER_ORIGIN);

  let videoMakerOpen = $state(false);
  let mediaPage = $state<ReturnType<typeof MediaPage>>();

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
      {#if hasVideoMaker}
        <Button variant="outline" onclick={() => (videoMakerOpen = true)} testId="media-video-maker">
          <SquarePlayIcon />
          {$t('lesson_video.button.label')}
        </Button>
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
