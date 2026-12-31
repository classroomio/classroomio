<script lang="ts">
  import { onDestroy } from 'svelte';
  import VideoIcon from '@lucide/svelte/icons/video';
  import PlayIcon from '@lucide/svelte/icons/play';
  import { Button } from '@cio/ui/base/button';
  import type { THeroVideo } from '@cio/utils/validation/media';
  import { AddVideoModal } from '$features/course/components/lesson';
  import { captureLessonVideoPicks } from '$features/course/components/lesson/media-picks';
  import { lessonVideoUpload } from '$features/course/components/lesson/store';
  import { t } from '$lib/utils/functions/translations';
  import { getHeroVideoThumbnail, getHeroVideoTitle, toStoredHeroVideo } from './utils';

  interface Props {
    video: THeroVideo | null | undefined;
    onChange: (video: THeroVideo | null) => void;
    class?: string;
  }

  let { video, onChange, class: className = '' }: Props = $props();

  let picking = $state(false);
  let stopCapture: (() => void) | null = null;

  const thumbnail = $derived(video ? getHeroVideoThumbnail(video) : null);
  const title = $derived(video ? getHeroVideoTitle(video) : '');

  function finishPicking() {
    stopCapture?.();
    stopCapture = null;
    picking = false;
    $lessonVideoUpload.isModalOpen = false;
  }

  function openPicker() {
    stopCapture?.();
    stopCapture = captureLessonVideoPicks((videos) => {
      const picked = videos[0];
      if (!picked) return;

      onChange(toStoredHeroVideo(picked as THeroVideo));
      finishPicking();
    });
    picking = true;
    $lessonVideoUpload.isModalOpen = true;
  }

  function handleClose() {
    if ($lessonVideoUpload.isUploading) return;

    finishPicking();
  }

  onDestroy(() => stopCapture?.());
</script>

<div class={className}>
  <p class="mb-1 font-bold">{$t('landing_hero_video.label')}</p>
  <p class="ui:text-muted-foreground mb-3 text-sm">{$t('landing_hero_video.description')}</p>

  {#if video}
    <div class="ui:border-border relative mb-3 overflow-hidden rounded-md border bg-black">
      {#if thumbnail}
        <img src={thumbnail} alt="" class="block aspect-video w-full object-cover" />
      {:else}
        <div class="aspect-video w-full"></div>
      {/if}
      <span
        class="absolute top-1/2 left-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-black"
        aria-hidden="true"
      >
        <PlayIcon class="ml-0.5 size-5" fill="currentColor" />
      </span>
    </div>
    <p class="mb-3 truncate text-sm" {title}>{title}</p>
  {:else}
    <div
      class="ui:border-border ui:bg-muted ui:text-muted-foreground mb-3 flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed text-xs"
    >
      <VideoIcon class="size-5" />
      {$t('landing_hero_video.empty')}
    </div>
  {/if}

  <div class="flex gap-2">
    <Button variant="outline" onclick={openPicker} testId="landing-hero-video-pick">
      {video ? $t('landing_hero_video.replace') : $t('landing_hero_video.add')}
    </Button>
    {#if video}
      <Button variant="outline" onclick={() => onChange(null)} testId="landing-hero-video-remove">
        {$t('landing_hero_video.remove')}
      </Button>
    {/if}
  </div>
</div>

{#if picking}
  <AddVideoModal single picking onClose={handleClose} />
{/if}
