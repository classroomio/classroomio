<script lang="ts">
  import PlayIcon from '@lucide/svelte/icons/play';
  import StoryVideoDialog from '$lib/components/homepage/story-video-dialog.svelte';
  import type { StoryVideo } from '$lib/data/homepage-data';

  interface Props {
    video: StoryVideo;
    heading?: string;
    description?: string;
    buttonLabel?: string;
  }

  let { video, heading = 'Customer testimonial', description = '', buttonLabel = 'Watch video' }: Props = $props();

  let isOpen = $state(false);
  let opener = $state<HTMLElement | null>(null);

  function open(event: MouseEvent) {
    opener = event.currentTarget as HTMLElement;
    isOpen = true;
  }
</script>

<aside class="cs-aside cs-watch" data-in>
  <h2>{heading}</h2>
  <button type="button" class="cs-watch-poster" tabindex="-1" aria-hidden="true" onclick={open}>
    <img src={video.poster} alt="" loading="lazy" />
    {#if video.duration}<span class="cu-play">{video.duration}</span>{/if}
  </button>
  {#if description}<p>{description}</p>{/if}
  <button type="button" class="btn btn-line cs-watch-btn" onclick={open}>
    <PlayIcon size={14} aria-hidden="true" />
    {buttonLabel}
  </button>
</aside>

<StoryVideoDialog bind:open={isOpen} {video} {opener} />
