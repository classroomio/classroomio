<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import BlockHeader from '../primitives/block-header.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props, variant }: SiteBlockProps<'posts'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const posts = $derived((ctx.dataFor(id).posts ?? []).slice(0, props.query?.limit ?? 3));
  const fields = $derived(props.query?.fields ?? ['cover', 'excerpt']);
  const show = (field: (typeof fields)[number]) => fields.includes(field);
  const layout = $derived(variant ?? 'cards');

  function formatDate(value: string): string {
    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
</script>

<div class="ui:flex ui:flex-col ui:gap-10">
  <BlockHeader eyebrow={props.eyebrow} title={props.title} />

  {#if posts.length > 0}
    <ul
      class={cn(
        'ui:m-0 ui:list-none ui:p-0',
        layout === 'list'
          ? 'ui:flex ui:flex-col'
          : layout === 'joined'
            ? 'ui:grid ui:border ui:border-[var(--landing-border)] ui:grid-cols-1 ui:@[700px]:grid-cols-3 ui:divide-y ui:@[700px]:divide-y-0 ui:@[700px]:divide-x ui:divide-[var(--landing-border)]'
            : 'ui:grid ui:gap-5 ui:grid-cols-1 ui:@[700px]:grid-cols-2 ui:@[1000px]:grid-cols-3'
      )}
    >
      {#each posts as post (post.id)}
        {@const href = ctx.href({ kind: 'post', value: post.slug })}
        <li class={cn(layout === 'list' && t.faqItem)}>
          <article
            class={cn(
              'ui:flex ui:h-full ui:gap-4',
              layout === 'list' ? 'ui:items-center ui:py-5' : 'ui:flex-col',
              layout === 'joined' && 'ui:p-5',
              layout === 'cards' && [t.card, 'ui:p-0 ui:overflow-hidden']
            )}
          >
            {#if show('cover') && post.cover}
              <img
                src={post.cover}
                alt=""
                loading="lazy"
                class={cn(
                  'ui:block ui:object-cover',
                  layout === 'list' ? 'ui:h-20 ui:w-32 ui:shrink-0' : 'ui:aspect-[16/10] ui:w-full'
                )}
              />
            {/if}
            <div class={cn('ui:flex ui:flex-col ui:gap-2', layout === 'cards' && 'ui:p-5')}>
              <h3 class={cn(t.cardTitle, 'ui:text-lg')}>
                <a {href} class="ui:text-inherit ui:no-underline ui:hover:underline">{post.title}</a>
              </h3>
              {#if show('excerpt') && post.excerpt}<p class={cn(t.body, 'ui:m-0 ui:line-clamp-3')}>
                  {post.excerpt}
                </p>{/if}
              <p class="ui:m-0 ui:flex ui:flex-wrap ui:gap-x-3 ui:text-xs ui:text-[var(--landing-fg-faint)]">
                {#if show('author') && post.author}<span>{post.author}</span>{/if}
                {#if show('date') && post.date}<span>{formatDate(post.date)}</span>{/if}
                {#if show('readTime') && post.readMinutes}<span>{ctx.label('readTime', post.readMinutes)}</span>{/if}
              </p>
            </div>
          </article>
        </li>
      {/each}
    </ul>
  {:else}
    <BlockEmpty message={ctx.label('emptyPosts')} />
  {/if}
</div>
