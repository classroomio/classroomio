<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'logo-strip'> = $props();

  const ctx = getSiteRenderContext();

  const items = $derived(props.items ?? []);
  const speedClass = $derived(
    props.speed === 'slow' ? 'sb-marquee-slow' : props.speed === 'fast' ? 'sb-marquee-fast' : 'sb-marquee-normal'
  );
  const logoClass = $derived(
    cn(
      'ui:flex ui:h-10 ui:shrink-0 ui:items-center ui:text-lg ui:font-semibold ui:text-[var(--landing-fg-muted)] ui:transition',
      props.grayscale && 'ui:opacity-70 ui:grayscale ui:hover:opacity-100 ui:hover:grayscale-0'
    )
  );
</script>

{#snippet logo(item: (typeof items)[number])}
  <li class={logoClass}>
    {#if item.image?.url}
      <img src={item.image.url} alt={item.name} loading="lazy" class="ui:h-8 ui:w-auto ui:max-w-40 ui:object-contain" />
    {:else}
      <span>{item.name}</span>
    {/if}
  </li>
{/snippet}

{#if items.length > 0}
  <div class="ui:flex ui:flex-col ui:items-center ui:gap-6">
    {#if props.title}
      <p class={cn(ctx.tokens.eyebrow, 'ui:text-[var(--landing-fg-muted)]')}>{props.title}</p>
    {/if}
    {#if props.marquee}
      <div class="sb-marquee ui:w-full ui:overflow-hidden">
        <div class={cn('sb-marquee-track', speedClass)}>
          <ul class="ui:m-0 ui:flex ui:list-none ui:items-center ui:gap-12 ui:p-0 ui:pr-12">
            {#each items as item (item.id)}{@render logo(item)}{/each}
          </ul>
          <ul
            class="sb-marquee-copy ui:m-0 ui:flex ui:list-none ui:items-center ui:gap-12 ui:p-0 ui:pr-12"
            aria-hidden="true"
          >
            {#each items as item (item.id)}{@render logo(item)}{/each}
          </ul>
        </div>
      </div>
    {:else}
      <ul
        class="ui:m-0 ui:flex ui:list-none ui:flex-wrap ui:items-center ui:justify-center ui:gap-x-12 ui:gap-y-4 ui:p-0"
      >
        {#each items as item (item.id)}{@render logo(item)}{/each}
      </ul>
    {/if}
  </div>
{/if}

<style>
  .sb-marquee-track {
    display: flex;
    width: max-content;
  }
  .sb-marquee-copy {
    display: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    .sb-marquee-copy {
      display: flex;
    }
    .sb-marquee-track {
      animation: sb-marquee var(--sb-marquee-duration, 35s) linear infinite;
    }
    .sb-marquee:hover .sb-marquee-track {
      animation-play-state: paused;
    }
    .sb-marquee-slow {
      --sb-marquee-duration: 60s;
    }
    .sb-marquee-normal {
      --sb-marquee-duration: 35s;
    }
    .sb-marquee-fast {
      --sb-marquee-duration: 20s;
    }
  }
  @keyframes sb-marquee {
    to {
      transform: translateX(-50%);
    }
  }
</style>
