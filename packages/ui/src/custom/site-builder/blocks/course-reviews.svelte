<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import Avatar from '../primitives/avatar.svelte';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import BlockHeader from '../primitives/block-header.svelte';
  import SiteIcon from '../primitives/site-icon.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props, variant }: SiteBlockProps<'course-reviews'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const reviews = $derived((ctx.dataFor(id).reviews ?? []).slice(0, props.limit ?? 3));
</script>

<div class="ui:flex ui:flex-col ui:gap-10">
  <BlockHeader title={props.title} />

  {#if reviews.length > 0}
    <ul
      class={cn(
        'ui:m-0 ui:list-none ui:p-0',
        variant === 'wall'
          ? 'ui:[column-count:1] ui:@[640px]:[column-count:2] ui:@[1000px]:[column-count:3] ui:gap-4'
          : 'ui:grid ui:gap-4 ui:grid-cols-1 ui:@[700px]:grid-cols-2 ui:@[1000px]:grid-cols-3'
      )}
    >
      {#each reviews as review (review.id)}
        <li class={cn(variant === 'wall' && 'ui:mb-4 ui:break-inside-avoid')}>
          <figure class={cn(t.card, 'ui:m-0 ui:flex ui:h-full ui:flex-col ui:gap-4')}>
            <div
              class="ui:flex ui:gap-0.5 ui:text-[var(--landing-accent)]"
              role="img"
              aria-label={review.rating + ' / 5'}
            >
              {#each [1, 2, 3, 4, 5] as star (star)}
                <SiteIcon name="star" class={cn('ui:size-4', star > review.rating && 'ui:opacity-25')} />
              {/each}
            </div>
            <blockquote class={cn(t.quote, 'ui:m-0 ui:text-sm')}>{review.description}</blockquote>
            <figcaption class="ui:mt-auto ui:flex ui:items-center ui:gap-3">
              <Avatar src={review.avatarUrl} name={review.name} class="ui:size-8" />
              <span class="ui:text-sm ui:font-medium ui:text-[var(--landing-fg)]">{review.name}</span>
            </figcaption>
          </figure>
        </li>
      {/each}
    </ul>
  {:else}
    <BlockEmpty message={ctx.label('emptyReviews')} />
  {/if}
</div>
