<script module lang="ts">
  function loadMediaPlayer() {
    return import('../media-player');
  }
</script>

<script lang="ts">
  import PlayIcon from '@lucide/svelte/icons/play';
  import { formatVimeoEmbedUrl, formatYoutubeEmbedUrl, isValidVimeoUrl, isValidYoutubeUrl } from '@cio/utils';
  import type { LandingHeroVideo } from './types';

  interface Props {
    video: LandingHeroVideo;
    /** Frame classes (radius, border, shadow) for the theme. */
    class?: string;
    /** Size of the play button. */
    size?: 'md' | 'lg';
  }

  let { video, class: className = '', size = 'lg' }: Props = $props();

  let playing = $state(false);
  let resolvedUrl = $state<string | null>(null);

  const isYoutube = $derived(video.type === 'youtube' || (video.type === 'generic' && isValidYoutubeUrl(video.url)));
  const isVimeo = $derived(video.type === 'vimeo' || (video.type === 'generic' && isValidVimeoUrl(video.url)));
  const embedUrl = $derived.by(() => {
    if (isYoutube) return withAutoplay(formatYoutubeEmbedUrl(video.url));
    if (isVimeo) return withAutoplay(formatVimeoEmbedUrl(video.url));

    return null;
  });
  const playLabel = $derived(video.playLabel ?? 'Play video');
  const playbackErrorLabel = $derived(video.playbackErrorLabel ?? 'Loading this video failed.');
  const playbackReloadLabel = $derived(video.playbackReloadLabel ?? 'Reload video');
  const title = $derived(video.title?.trim() || playLabel);

  function withAutoplay(url: string): string {
    const separator = url.includes('?') ? '&' : '?';

    return `${url}${separator}autoplay=1`;
  }

  async function play() {
    if (video.resolveUrl) {
      resolvedUrl = await video.resolveUrl().catch(() => null);
    }

    playing = true;
  }

  async function handlePlaybackReload(): Promise<boolean> {
    if (!video.resolveUrl) return true;

    const freshUrl = await video.resolveUrl().catch(() => null);

    if (!freshUrl) return false;

    resolvedUrl = freshUrl;

    return true;
  }
</script>

<div
  data-landing-hero-video
  class="ui:relative ui:aspect-video ui:w-full ui:overflow-hidden ui:bg-black ui:rounded-[var(--landing-radius-card)] ui:border ui:border-[var(--landing-border)] ui:shadow-[var(--landing-shadow-card)] {className}"
>
  {#if !playing}
    <button
      type="button"
      onclick={play}
      aria-label={playLabel}
      class="ui:group ui:absolute ui:inset-0 ui:flex ui:items-center ui:justify-center ui:cursor-pointer ui:focus-visible:outline-none ui:focus-visible:ring-2 ui:focus-visible:ring-[var(--landing-accent)] ui:focus-visible:ring-inset"
    >
      {#if video.thumbnailUrl}
        <img
          src={video.thumbnailUrl}
          alt=""
          class="ui:absolute ui:inset-0 ui:size-full ui:object-cover ui:transition-transform ui:duration-500 ui:group-hover:scale-[1.02] ui:motion-reduce:transition-none"
        />
      {:else}
        <span
          aria-hidden="true"
          class="ui:absolute ui:inset-0 ui:bg-[radial-gradient(circle_at_30%_20%,color-mix(in_oklab,var(--landing-accent)_55%,transparent),transparent_60%),linear-gradient(135deg,#111114,#26262c)]"
        ></span>
      {/if}
      <span
        aria-hidden="true"
        class="ui:absolute ui:inset-0 ui:bg-black/15 ui:transition-colors ui:group-hover:bg-black/25"
      ></span>
      <span
        aria-hidden="true"
        class="ui:relative ui:flex ui:items-center ui:justify-center ui:rounded-full ui:bg-[var(--landing-accent)] ui:text-[var(--landing-accent-fg)] ui:shadow-[0_12px_40px_-8px_rgba(0,0,0,0.55)] ui:ring-8 ui:ring-white/20 ui:transition-transform ui:duration-300 ui:group-hover:scale-110 ui:motion-reduce:transition-none {size ===
        'lg'
          ? 'ui:size-16 ui:md:size-20'
          : 'ui:size-12 ui:md:size-14'}"
      >
        <PlayIcon
          class="ui:ml-1 {size === 'lg' ? 'ui:size-7 ui:md:size-8' : 'ui:size-5 ui:md:size-6'}"
          fill="currentColor"
        />
      </span>
    </button>
  {:else if embedUrl}
    <iframe
      src={embedUrl}
      {title}
      class="ui:absolute ui:inset-0 ui:size-full ui:border-0"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      allowfullscreen
    ></iframe>
  {:else}
    {#await loadMediaPlayer() then { MediaPlayer }}
      <MediaPlayer
        class="ui:absolute ui:inset-0 ui:flex ui:items-center ui:[&>*]:w-full"
        source={{
          type: video.type,
          url: resolvedUrl ?? video.url,
          hls: video.hls,
          metadata: { thumbnailUrl: video.thumbnailUrl ?? undefined, title: video.title ?? undefined }
        }}
        options={{
          autoplay: true,
          controls: true,
          playsinline: true,
          width: '100%',
          maxHeight: '100%',
          isLearnerView: true,
          playbackErrorLabel,
          playbackReloadLabel,
          onPlaybackReload: video.resolveUrl ? handlePlaybackReload : undefined,
          onBeforeHlsLoad: video.hls ? video.onBeforeHlsLoad : undefined
        }}
      />
    {/await}
  {/if}
</div>
