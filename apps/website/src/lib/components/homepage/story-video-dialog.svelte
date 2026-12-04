<script lang="ts">
  import XIcon from '@lucide/svelte/icons/x';
  import * as Dialog from '@cio/ui/base/dialog';
  import type { StoryVideo } from '$lib/data/homepage-data';

  interface Props {
    open: boolean;
    video: StoryVideo | null;
    opener: HTMLElement | null;
  }

  let { open = $bindable(), video, opener }: Props = $props();

  function returnFocusToOpener(event: Event) {
    if (!opener) return;

    event.preventDefault();
    opener.focus();
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content showCloseButton={false} class="story-video" onCloseAutoFocus={returnFocusToOpener}>
    <div class="story-video-head">
      {#if video}
        <Dialog.Title class="story-video-title">{video.title}</Dialog.Title>
      {/if}
      <Dialog.Close class="story-video-close" aria-label="Close video">
        <XIcon size={18} aria-hidden="true" />
      </Dialog.Close>
    </div>
    {#if video}
      <!-- svelte-ignore a11y_media_has_caption -->
      <video
        class="story-video-player"
        src={video.src}
        poster={video.poster}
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
    --story-video-head: 52px;
    --story-video-pad: 12px;
    width: min(92vw, 960px, calc((88vh - var(--story-video-head) - var(--story-video-pad)) * 16 / 9));
    min-width: 0;
    max-width: none;
    gap: 0;
    padding: 0 var(--story-video-pad) var(--story-video-pad);
    background: #fff;
    border: 1px solid var(--line, #e7e7e4);
    border-radius: 16px;
  }

  .story-video-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    height: var(--story-video-head);
    padding-left: 4px;
  }

  :global(.story-video-title) {
    overflow: hidden;
    color: var(--ink, #0e0f13);
    font-size: 15px;
    font-weight: 500;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  :global(.story-video-close) {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    margin-left: auto;
    color: var(--ink, #0e0f13);
    background: var(--panel, #f4f4f3);
    border-radius: 50%;
    transition: background 0.2s;
  }

  :global(.story-video-close:hover) {
    background: var(--line, #e7e7e4);
  }

  :global(.story-video-close:focus-visible) {
    outline: 2px solid var(--blue, #0542cc);
    outline-offset: 2px;
  }

  .story-video-player {
    display: block;
    width: 100%;
    max-width: none;
    aspect-ratio: 16 / 9;
    object-fit: contain;
    background: #000;
    border-radius: 10px;
  }
</style>
