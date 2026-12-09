<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockHeader from '../primitives/block-header.svelte';
  import SiteIcon from '../primitives/site-icon.svelte';
  import type { SiteBlockProps } from '../types';

  let { props, variant }: SiteBlockProps<'bento'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const items = $derived(props.items ?? []);
  const glass = $derived(variant === 'glass');
  const spanClass = {
    1: 'ui:@[900px]:col-span-1',
    2: 'ui:@[640px]:col-span-2 ui:@[900px]:col-span-2',
    3: 'ui:@[640px]:col-span-2 ui:@[900px]:col-span-3'
  };
  const tileClass = $derived(
    glass
      ? 'ui:rounded-[calc(var(--landing-radius-card)+4px)] ui:border ui:border-[color-mix(in_oklab,var(--landing-fg)_10%,transparent)] ui:bg-[linear-gradient(180deg,color-mix(in_oklab,var(--landing-fg)_6%,transparent),color-mix(in_oklab,var(--landing-fg)_2%,transparent))] ui:shadow-[inset_0_1px_0_color-mix(in_oklab,var(--landing-fg)_10%,transparent)]'
      : cn(t.card, 'ui:p-0')
  );
</script>

<div class="ui:flex ui:flex-col ui:gap-10">
  <BlockHeader eyebrow={props.eyebrow} title={props.title} subtitle={props.subtitle} />

  {#if items.length > 0}
    <ul
      class="ui:m-0 ui:grid ui:list-none ui:grid-cols-1 ui:gap-4 ui:p-0 ui:@[640px]:grid-cols-2 ui:@[900px]:grid-cols-3 ui:@[900px]:auto-rows-[minmax(15rem,auto)]"
    >
      {#each items as item (item.id)}
        {@const href = ctx.href(item.link)}
        <li
          class={cn(
            'ui:group ui:relative ui:flex ui:flex-col ui:overflow-hidden',
            tileClass,
            spanClass[item.span ?? 1],
            item.tall && 'ui:@[900px]:row-span-2'
          )}
        >
          <div class="ui:relative ui:z-[1] ui:flex ui:flex-col ui:gap-3 ui:p-6">
            {#if item.icon}
              <span class={t.iconTile}><SiteIcon name={item.icon} /></span>
            {/if}
            {#if item.eyebrow}
              <p class={cn(t.eyebrow, 'ui:m-0')}>{item.eyebrow}</p>
            {/if}
            {#if item.title}
              <h3 class={cn(t.cardTitle, 'ui:text-lg')}>
                {#if href}
                  <a {href} class="ui:after:absolute ui:after:inset-0 ui:hover:underline">{item.title}</a>
                {:else}
                  {item.title}
                {/if}
              </h3>
            {/if}
            {#if item.text}<p class={cn(t.cardText, 'ui:mt-0 ui:max-w-prose')}>{item.text}</p>{/if}
          </div>
          {#if item.image?.url}
            <div class="ui:relative ui:mt-auto ui:min-h-40 ui:flex-1 ui:overflow-hidden ui:pl-6">
              <img
                src={item.image.url}
                alt={item.image.alt ?? ''}
                loading="lazy"
                class="ui:absolute ui:inset-0 ui:left-6 ui:h-full ui:w-[calc(100%-1.5rem)] ui:rounded-tl-[var(--landing-radius-card)] ui:border-t ui:border-l ui:border-[color-mix(in_oklab,var(--landing-fg)_12%,transparent)] ui:object-cover ui:object-left-top ui:transition-transform ui:duration-500 ui:group-hover:scale-[1.02]"
              />
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if ctx.editing}
    <p class={t.body}>{ctx.label('placeholderText')}</p>
  {/if}
</div>
