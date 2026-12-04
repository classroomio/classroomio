<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import type { StoryVideo } from '$lib/data/homepage-data';

  interface Props {
    open: boolean;
    video: StoryVideo | null;
  }

  let { open = $bindable(), video }: Props = $props();

  let videoRatio = $derived(video ? video.width / video.height : 16 / 9);
</script>

<Dialog.Root bind:open>
  <Dialog.Content showCloseButton={false} class="story-video" style="--story-video-ratio: {videoRatio}">
    <Dialog.Close class="story-video-close" aria-label="Close video">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        aria-hidden="true"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </Dialog.Close>
    {#if video}
      <Dialog.Title class="sr-only">{video.title}</Dialog.Title>
      <!-- svelte-ignore a11y_media_has_caption -->
      <video
        class="story-video-player"
        src={video.src}
        poster={video.poster}
        width={video.width}
        height={video.height}
        controls
        autoplay
        playsinline
        preload="metadata"
      ></video>
    {/if}
  </Dialog.Content>
</Dialog.Root>

<style>
  :global(.story-video) {
    width: min(94vw, 1120px, calc(88vh * var(--story-video-ratio)));
    min-width: 0;
    max-width: none;
    gap: 0;
    padding: 0;
    overflow: hidden;
    background: #000;
    border: 0;
    border-radius: 14px;
  }

  :global(.story-video-close) {
    position: absolute;
    top: 12px;
    right: 12px;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    color: #fff;
    background: rgba(0, 0, 0, 0.6);
    border-radius: 50%;
    transition: background 0.2s;
  }

  :global(.story-video-close:hover) {
    background: rgba(0, 0, 0, 0.85);
  }

  :global(.story-video-close:focus-visible) {
    outline: 2px solid #fff;
    outline-offset: 2px;
  }

  .story-video-player {
    display: block;
    width: 100%;
    max-width: none;
    height: auto;
    aspect-ratio: var(--story-video-ratio);
    background: #000;
  }
</style>
