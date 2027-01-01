<script lang="ts">
  import * as Page from '@cio/ui/base/page';
  import { untrack } from 'svelte';
  import { page } from '$app/state';
  import { VideoMakerButton } from '$features/lesson-video';
  import type { LessonVideoMonth } from '$features/lesson-video/utils/types';
  import { showLessonVideoLimit, showOutOfCredits, whyNoNewVideo } from '$features/lesson-video/utils/monthly-limit';
  import { clearVideoFormRequest, hasVideoMaker, isVideoFormRequested } from '$features/lesson-video/utils/video-maker';
  import { MediaPage, UploadMediaActions, VideoMakerDialog } from '$features/media';
  import { mediaApi } from '$features/media/api';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';

  let { data } = $props();

  let videoMakerOpen = $state(false);
  let isOpeningVideoMaker = $state(false);
  let monthlyVideos = $state<LessonVideoMonth>();
  let mediaPage = $state<ReturnType<typeof MediaPage>>();

  /** Says at once when no video can be made, before the teacher writes a text for it. */
  async function openVideoMaker() {
    isOpeningVideoMaker = true;
    monthlyVideos = await mediaApi.getVideosOfMonth();
    isOpeningVideoMaker = false;

    if (showLessonVideoLimit(monthlyVideos) || showOutOfCredits(monthlyVideos)) return;

    const reason = whyNoNewVideo(monthlyVideos);
    if (reason) snackbar.error(reason);
    else videoMakerOpen = true;
  }

  $effect(() => {
    if (!isVideoFormRequested(page.url)) return;

    untrack(() => {
      void openVideoMaker();
      void clearVideoFormRequest(page.url);
    });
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
        <VideoMakerButton isLoading={isOpeningVideoMaker} onclick={openVideoMaker} testId="media-video-maker" />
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

<VideoMakerDialog bind:open={videoMakerOpen} {monthlyVideos} onCreated={(asset) => mediaPage?.openVideoStudio(asset)} />
