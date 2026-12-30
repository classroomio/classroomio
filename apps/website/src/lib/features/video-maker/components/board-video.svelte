<script lang="ts">
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import Volume2 from '@lucide/svelte/icons/volume-2';
  import VolumeX from '@lucide/svelte/icons/volume-x';
  import { onMount } from 'svelte';
  import type { Board } from '../types';

  interface Props {
    board: Board;
    autoplay?: boolean;
    eager?: boolean;
    bare?: boolean;
    speaking?: boolean;
  }

  let { board, autoplay = true, eager = false, bare = false, speaking = $bindable(false) }: Props = $props();

  const NARROW_WIDTH = 500;
  const WIDE_WIDTH = 640;
  const SILENT_SPEED = 1.8;
  const LAST_FRAME = 0.1;

  let figure = $state<HTMLElement | null>(null);
  let video = $state<HTMLVideoElement | null>(null);
  let frame = $state<HTMLCanvasElement | null>(null);
  let near = $state(false);
  let playing = $state(false);
  let started = $state(false);
  let frozen = $state(false);
  let width = $state(0);
  let time = $state(0);
  let userPaused = false;
  let canAutoplay = false;
  let visible = false;
  let shownClip = '';
  let resumeAt = 0;

  const line = $derived(board.narration?.find((entry) => time >= entry.start && time < entry.end));
  const voiceLabel = $derived(speaking ? 'Mute' : 'Hear the voice');
  const captionLength = $derived(width > WIDE_WIDTH ? 8 : width > NARROW_WIDTH ? 6 : 4);
  const caption = $derived.by(() => {
    if (!line || !started) return null;

    const spoken = Math.max(
      0,
      line.words.findLastIndex(([start]) => time >= start)
    );
    const first = Math.floor(spoken / captionLength) * captionLength;

    return { words: line.words.slice(first, first + captionLength), active: spoken - first };
  });

  function start() {
    if (!video) return;

    video.playbackRate = board.narration ? 1 : SILENT_SPEED;
    video.play().catch(() => {});
  }

  function togglePlay() {
    if (!video) return;

    userPaused = !video.paused;
    if (userPaused) {
      video.pause();
      return;
    }

    near = true;
    requestAnimationFrame(start);
  }

  function silenceOthers(event: Event) {
    if ((event as CustomEvent<HTMLElement>).detail !== figure) speaking = false;
  }

  /** Turns the voice on from the start of the clip, or off where it is. */
  export function toggleSound() {
    if (!video) return;

    speaking = !speaking;
    if (!speaking) return;

    window.dispatchEvent(new CustomEvent('board-voice', { detail: figure }));
    userPaused = false;
    near = true;
    video.muted = false;
    video.currentTime = 0;
    start();
  }

  function keepFrame() {
    if (!video || !frame || video.readyState < 2) return;

    frame.width = video.videoWidth;
    frame.height = video.videoHeight;
    frame.getContext('2d')?.drawImage(video, 0, 0);
    frozen = true;
  }

  $effect.pre(() => {
    if (board.video === shownClip) return;

    if (shownClip) keepFrame();
    if (video?.readyState) resumeAt = video.currentTime;
    shownClip = board.video;
  });

  function resumeClip() {
    if (!video) return;

    if (resumeAt > 0 && resumeAt < video.duration) video.currentTime = resumeAt;
    else if (!board.still && !canAutoplay && !started) video.currentTime = video.duration - LAST_FRAME;
    resumeAt = 0;
    if (visible && !userPaused && (canAutoplay || started)) start();
  }

  onMount(() => {
    canAutoplay = autoplay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.addEventListener('board-voice', silenceOthers);

    const loader = new IntersectionObserver(([entry]) => (near ||= entry.isIntersecting), { rootMargin: '300px' });
    const player = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (!visible) video?.pause();
        else if (!userPaused && (canAutoplay || started)) start();
      },
      { threshold: 0.35 }
    );
    if (figure) {
      if (canAutoplay) loader.observe(figure);
      player.observe(figure);
    }

    return () => {
      loader.disconnect();
      player.disconnect();
      window.removeEventListener('board-voice', silenceOthers);
    };
  });

  $effect(() => {
    if (!playing || !board.narration) return;

    let request = 0;
    const follow = () => {
      if (video) time = video.currentTime;
      request = requestAnimationFrame(follow);
    };
    request = requestAnimationFrame(follow);

    return () => cancelAnimationFrame(request);
  });
</script>

<figure class="vm-board" class:speaking bind:this={figure}>
  <div class="vm-view" bind:clientWidth={width}>
    <video
      bind:this={video}
      src={board.video}
      poster={board.still}
      aria-label={board.label}
      width="1280"
      height="720"
      preload={eager || near || !board.still ? 'auto' : 'none'}
      muted={!speaking}
      loop
      playsinline
      onplay={() => {
        playing = true;
        started = true;
      }}
      onpause={() => (playing = false)}
      onloadedmetadata={resumeClip}
      onplaying={() => (frozen = false)}
      onseeked={() => (frozen = false)}
      ontimeupdate={() => {
        if (video) time = video.currentTime;
      }}
    ></video>
    <canvas bind:this={frame} class="vm-frame" class:on={frozen} aria-hidden="true"></canvas>

    {#if !bare}
      <div class="vm-over">
        <button
          type="button"
          class="vm-control"
          onclick={togglePlay}
          aria-label="{playing ? 'Pause' : 'Play'}: {board.label}"
        >
          {#if playing}<Pause size={18} fill="currentColor" />{:else}<Play size={18} fill="currentColor" />{/if}
        </button>
        {#if board.narration}
          <p class="vm-caption" aria-hidden="true">
            {#if caption}<span
                >{#each caption.words as [start, word], index (start)}<b class:on={index === caption.active}>{word}</b
                  >{' '}{/each}</span
              >{/if}
          </p>
          <button type="button" class="vm-control vm-voice" onclick={toggleSound} aria-label={voiceLabel}>
            {#if speaking}<Volume2 size={18} />{:else}<VolumeX size={18} />{/if}
            <span>{voiceLabel}</span>
          </button>
        {/if}
      </div>
    {/if}
  </div>
</figure>
