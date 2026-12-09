<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'image'> = $props();

  const ctx = getSiteRenderContext();

  const ratioClass = {
    '16/9': 'ui:aspect-[16/9]',
    '4/3': 'ui:aspect-[4/3]',
    '1/1': 'ui:aspect-square',
    '3/2': 'ui:aspect-[3/2]',
    auto: ''
  };

  const frame = $derived(props.frame ?? 'none');
  const framed = $derived(frame !== 'none');
  const frameShell =
    'ui:relative ui:overflow-hidden ui:rounded-[calc(var(--landing-radius-card)+6px)] ui:border ui:border-[color-mix(in_oklab,var(--landing-fg)_14%,transparent)] ui:bg-[color-mix(in_oklab,var(--landing-card)_88%,transparent)] ui:p-1.5 ui:shadow-[0_40px_120px_-40px_color-mix(in_oklab,var(--landing-accent)_55%,transparent)]';
  const tiltStyle = 'transform: perspective(2400px) rotateX(16deg); transform-origin: 50% 100%;';

  const href = $derived(ctx.href(props.link));
  const ratio = $derived(ratioClass[props.ratio ?? '16/9']);
</script>

{#snippet picture()}
  <img
    src={props.image?.url}
    alt={props.image?.alt ?? ''}
    loading="lazy"
    class={cn('ui:block ui:w-full ui:object-cover', ratio, props.ratio === 'auto' && 'ui:h-auto')}
  />
{/snippet}

{#if props.image?.url}
  <figure class={cn('ui:m-0', framed && 'ui:relative')}>
    {#if frame === 'glow' || frame === 'tilt'}
      <div
        class="ui:pointer-events-none ui:absolute ui:-inset-x-8 ui:-top-10 ui:bottom-0 ui:rounded-[50%] ui:bg-[color-mix(in_oklab,var(--landing-accent)_35%,transparent)] ui:blur-3xl"
        aria-hidden="true"
      ></div>
    {/if}
    <div class={framed ? frameShell : ctx.tokens.media} style={frame === 'tilt' ? tiltStyle : undefined}>
      {#if frame === 'window'}
        <div class="ui:flex ui:items-center ui:gap-1.5 ui:px-2.5 ui:pt-1 ui:pb-2.5" aria-hidden="true">
          <span class="ui:size-2.5 ui:rounded-full ui:bg-[color-mix(in_oklab,var(--landing-fg)_22%,transparent)]"
          ></span>
          <span class="ui:size-2.5 ui:rounded-full ui:bg-[color-mix(in_oklab,var(--landing-fg)_22%,transparent)]"
          ></span>
          <span class="ui:size-2.5 ui:rounded-full ui:bg-[color-mix(in_oklab,var(--landing-fg)_22%,transparent)]"
          ></span>
        </div>
      {/if}
      <div class={framed ? 'ui:overflow-hidden ui:rounded-[var(--landing-radius-card)]' : ''}>
        {#if href}
          <a {href}>{@render picture()}</a>
        {:else}
          {@render picture()}
        {/if}
      </div>
    </div>
    {#if props.caption}
      <figcaption class={cn(ctx.tokens.body, 'ui:mt-2 ui:text-xs')}>{props.caption}</figcaption>
    {/if}
  </figure>
{:else if ctx.editing}
  <BlockEmpty message={ctx.label('imagePlaceholder')} class={ratio} />
{/if}
