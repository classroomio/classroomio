<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import Avatar from '../primitives/avatar.svelte';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import BlockHeader from '../primitives/block-header.svelte';
  import SiteIcon from '../primitives/site-icon.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props, variant }: SiteBlockProps<'testimonials'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  type Entry = { id: string; name: string; role?: string; text: string; avatar?: string; postUrl?: string };

  const entries = $derived.by<Entry[]>(() => {
    if (props.source === 'reviews') {
      return (ctx.dataFor(id).reviews ?? []).slice(0, props.limit ?? 3).map((review) => ({
        id: review.id,
        name: review.name,
        text: review.description,
        avatar: review.avatarUrl
      }));
    }

    return (props.items ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      role: item.role,
      text: item.text,
      avatar: item.avatar?.url,
      postUrl: item.postUrl
    }));
  });
  const layout = $derived(variant ?? 'cards');
</script>

{#snippet person(entry: Entry)}
  <div class="ui:flex ui:items-center ui:gap-3">
    <Avatar src={entry.avatar} name={entry.name} />
    <div class="ui:min-w-0">
      <p class="ui:m-0 ui:truncate ui:text-sm ui:font-semibold ui:text-[var(--landing-fg)]">{entry.name}</p>
      {#if entry.role}<p class="ui:m-0 ui:truncate ui:text-xs ui:text-[var(--landing-fg-muted)]">{entry.role}</p>{/if}
    </div>
  </div>
{/snippet}

{#snippet card(entry: Entry)}
  <figure class={cn(t.card, 'ui:m-0 ui:flex ui:h-full ui:flex-col ui:justify-between ui:gap-6')}>
    <blockquote class={cn(t.quote, 'ui:m-0')}>{entry.text}</blockquote>
    <figcaption>{@render person(entry)}</figcaption>
  </figure>
{/snippet}

<div class="ui:flex ui:flex-col ui:gap-10">
  <BlockHeader eyebrow={props.eyebrow} title={props.title} />

  {#if entries.length === 0}
    <BlockEmpty message={ctx.label('emptyReviews')} />
  {:else if layout === 'single'}
    <figure class="ui:m-0 ui:mx-auto ui:flex ui:max-w-3xl ui:flex-col ui:items-center ui:gap-6 ui:text-center">
      <SiteIcon name="quote" class="ui:size-8 ui:text-[var(--landing-accent)]" />
      <blockquote class={cn(t.quote, 'ui:m-0 ui:text-2xl ui:leading-snug')}>{entries[0].text}</blockquote>
      <figcaption>{@render person(entries[0])}</figcaption>
    </figure>
  {:else if layout === 'carousel'}
    <ul class="ui:m-0 ui:flex ui:list-none ui:snap-x ui:snap-mandatory ui:gap-4 ui:overflow-x-auto ui:p-0 ui:pb-4">
      {#each entries as entry (entry.id)}
        <li class="ui:w-[min(85%,360px)] ui:shrink-0 ui:snap-start">{@render card(entry)}</li>
      {/each}
    </ul>
  {:else if layout === 'wall'}
    <ul
      class="ui:m-0 ui:list-none ui:gap-4 ui:p-0 ui:[column-count:1] ui:@[640px]:[column-count:2] ui:@[1000px]:[column-count:3]"
    >
      {#each entries as entry (entry.id)}
        <li class="ui:mb-4 ui:break-inside-avoid">{@render card(entry)}</li>
      {/each}
    </ul>
  {:else if layout === 'social'}
    <ul
      class="ui:m-0 ui:grid ui:list-none ui:gap-4 ui:p-0 ui:grid-cols-1 ui:@[640px]:grid-cols-2 ui:@[1000px]:grid-cols-3"
    >
      {#each entries as entry (entry.id)}
        <li class={cn(t.card, 'ui:flex ui:flex-col ui:justify-between ui:gap-5')}>
          {@render person(entry)}
          <p class={cn(t.quote, 'ui:text-sm')}>{entry.text}</p>
          {#if entry.postUrl}
            <a
              href={ctx.href({ kind: 'url', value: entry.postUrl })}
              rel="noopener noreferrer"
              target="_blank"
              class="ui:inline-flex ui:items-center ui:gap-1 ui:text-xs ui:font-medium ui:text-[var(--landing-accent)] ui:no-underline ui:hover:underline"
            >
              {ctx.label('readMore')}
              <SiteIcon name="arrow-up-right" class="ui:size-3.5" />
            </a>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <ul
      class={cn(
        'ui:m-0 ui:list-none ui:p-0 ui:grid-cols-1 ui:@[700px]:grid-cols-2 ui:@[1000px]:grid-cols-3',
        ctx.theme === 'quartz' ? t.cardGrid : 'ui:grid ui:gap-4'
      )}
    >
      {#each entries as entry (entry.id)}
        <li>{@render card(entry)}</li>
      {/each}
    </ul>
  {/if}
</div>
