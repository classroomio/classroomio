<script lang="ts">
  import { cn } from '../../../tools';
  import ThemeHero from '../adapters/theme-hero.svelte';
  import { getSiteRenderContext } from '../context';
  import InlineText from '../primitives/inline-text.svelte';
  import SiteButton from '../primitives/site-button.svelte';
  import { backgroundClasses } from '../render/section-style';
  import type { SiteBlockProps } from '../types';

  let { id, props, variant }: SiteBlockProps<'hero'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const useTheme = $derived(variant === undefined && ctx.themeVariants);
  const layout = $derived(variant ?? 'split');
  const title = $derived(ctx.text(props.title, 'placeholderTitle'));
  const buttons = $derived(props.buttons ?? []);
  const stats = $derived(props.stats ?? []);
  const centered = $derived(layout === 'centered' || layout === 'image');
</script>

{#snippet copy()}
  <div class={cn('ui:flex ui:flex-col ui:gap-5', centered && 'ui:items-center ui:text-center')}>
    {#if props.eyebrow}<p class={t.eyebrow}>{props.eyebrow}</p>{/if}
    {#if title}
      <h1 class={cn(t.title, 'ui:text-4xl ui:@[768px]:text-6xl')}><InlineText text={title} /></h1>
    {/if}
    {#if props.text}<p class={cn(t.subtitle, 'ui:text-lg')}>{props.text}</p>{/if}
    {#if buttons.length > 0}
      <div class={cn('ui:flex ui:flex-wrap ui:gap-3', centered && 'ui:justify-center')}>
        {#each buttons as button (button.id)}<SiteButton {button} />{/each}
      </div>
    {/if}
    {#if stats.length > 0}
      <dl class="ui:m-0 ui:mt-4 ui:flex ui:flex-wrap ui:gap-x-10 ui:gap-y-4">
        {#each stats as stat (stat.id)}
          <div>
            <dt class={cn(t.statValue, 'ui:text-3xl')}>{stat.value}</dt>
            <dd class={cn(t.statLabel, 'ui:m-0 ui:mt-1')}>{stat.label}</dd>
          </div>
        {/each}
      </dl>
    {/if}
  </div>
{/snippet}

{#if useTheme}
  <ThemeHero {id} {props} />
{:else if layout === 'image' && props.image?.url}
  <div class={cn('ui:relative ui:isolate ui:overflow-hidden ui:py-24 ui:@[768px]:py-36', backgroundClasses('dark'))}>
    <img src={props.image.url} alt="" class="ui:absolute ui:inset-0 ui:-z-20 ui:size-full ui:object-cover" />
    <div class="ui:absolute ui:inset-0 ui:-z-10 ui:bg-[var(--landing-dark-bg)] ui:opacity-60"></div>
    <div class="ui:mx-auto ui:max-w-3xl ui:px-5">{@render copy()}</div>
  </div>
{:else if layout === 'centered'}
  <div class="ui:flex ui:flex-col ui:items-center ui:gap-10 ui:py-6">
    <div class="ui:max-w-3xl">{@render copy()}</div>
    {#if props.image?.url}
      <div class={cn(t.media, 'ui:max-w-4xl')}>
        <img src={props.image.url} alt={props.image.alt ?? ''} class="ui:block ui:h-auto ui:w-full" />
      </div>
    {/if}
  </div>
{:else}
  <div class="ui:grid ui:items-center ui:gap-10 ui:@[900px]:grid-cols-2">
    {@render copy()}
    {#if props.image?.url}
      <div class={cn(t.media, 'ui:aspect-[4/3] ui:max-h-[32rem] ui:w-full')}>
        <img src={props.image.url} alt={props.image.alt ?? ''} class="ui:block ui:size-full ui:object-cover" />
      </div>
    {/if}
  </div>
{/if}
