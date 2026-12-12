<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import { toVideoSource } from '../primitives/video-source';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'video'> = $props();

  const ctx = getSiteRenderContext();

  const source = $derived(toVideoSource(props.url));
  const ratioClass = $derived(props.ratio === '4/3' ? 'ui:aspect-[4/3]' : 'ui:aspect-video');
</script>

{#if source}
  <figure class="ui:m-0">
    <div class={cn(ctx.tokens.media, ratioClass, 'ui:bg-[var(--landing-dark-bg)]')}>
      {#if source.kind === 'file'}
        <video
          class="ui:size-full ui:object-cover"
          controls
          preload="metadata"
          poster={props.poster?.url}
          src={source.src}
        >
          <track kind="captions" />
        </video>
      {:else}
        <iframe
          class="ui:size-full ui:border-0"
          src={source.src}
          title={props.caption || props.poster?.alt || 'Video'}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture"
          referrerpolicy="strict-origin-when-cross-origin"
          allowfullscreen
        ></iframe>
      {/if}
    </div>
    {#if props.caption}
      <figcaption class={cn(ctx.tokens.body, 'ui:mt-2 ui:text-xs')}>{props.caption}</figcaption>
    {/if}
  </figure>
{:else if ctx.editing}
  <BlockEmpty message={ctx.label('videoPlaceholder')} class={ratioClass} />
{/if}
