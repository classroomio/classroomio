<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import type { SitePostItem } from '../types';

  interface Props {
    title: string;
    bodyHtml: string;
    cover?: { url: string; alt: string };
    publishedAt?: string;
    authorName?: string;
    readMinutes?: number;
    tags?: { name: string; slug: string }[];
    related?: SitePostItem[];
    postsHref?: string;
  }

  let {
    title,
    bodyHtml,
    cover,
    publishedAt,
    authorName,
    readMinutes,
    tags = [],
    related = [],
    postsHref
  }: Props = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const formattedDate = $derived.by(() => {
    if (!publishedAt) return '';

    const date = new Date(publishedAt);

    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  });

  const proseClass = $derived(
    cn(
      t.body,
      'ui:text-base ui:text-[var(--landing-fg)]',
      'ui:[&_h2]:mt-10 ui:[&_h2]:mb-3 ui:[&_h2]:text-2xl ui:[&_h2]:leading-tight ui:[&_h2]:text-[var(--landing-fg)] ui:[&_h2]:[font-family:var(--landing-font-heading)] ui:[&_h2]:[font-weight:var(--landing-heading-weight)]',
      'ui:[&_h3]:mt-8 ui:[&_h3]:mb-2 ui:[&_h3]:text-xl ui:[&_h3]:text-[var(--landing-fg)] ui:[&_h3]:[font-family:var(--landing-font-heading)] ui:[&_h3]:[font-weight:var(--landing-heading-weight)]',
      'ui:[&_h4]:mt-6 ui:[&_h4]:mb-2 ui:[&_h4]:text-lg ui:[&_h4]:font-semibold ui:[&_h4]:text-[var(--landing-fg)]',
      'ui:[&_p]:my-4 ui:[&_ul]:my-4 ui:[&_ul]:list-disc ui:[&_ul]:pl-6 ui:[&_ol]:my-4 ui:[&_ol]:list-decimal ui:[&_ol]:pl-6 ui:[&_li]:my-1',
      'ui:[&_a]:text-[var(--landing-accent)] ui:[&_a]:underline ui:[&_a]:underline-offset-2',
      'ui:[&_blockquote]:my-6 ui:[&_blockquote]:border-l-4 ui:[&_blockquote]:border-[var(--landing-accent)] ui:[&_blockquote]:pl-5 ui:[&_blockquote]:text-[var(--landing-fg-muted)] ui:[&_blockquote]:italic',
      'ui:[&_pre]:my-6 ui:[&_pre]:overflow-x-auto ui:[&_pre]:rounded-[var(--landing-radius-card)] ui:[&_pre]:bg-[var(--landing-card)] ui:[&_pre]:p-4 ui:[&_pre]:text-sm ui:[&_code]:[font-family:var(--landing-mono-family)]',
      'ui:[&_img]:my-6 ui:[&_img]:h-auto ui:[&_img]:max-w-full ui:[&_img]:rounded-[var(--landing-radius-card)]',
      'ui:[&_hr]:my-8 ui:[&_hr]:border-[var(--landing-border)]',
      'ui:[&_table]:my-6 ui:[&_table]:w-full ui:[&_table]:border-collapse ui:[&_th]:border ui:[&_th]:border-[var(--landing-border)] ui:[&_th]:p-2 ui:[&_th]:text-left ui:[&_td]:border ui:[&_td]:border-[var(--landing-border)] ui:[&_td]:p-2'
    )
  );
</script>

<article class="ui:mx-auto ui:flex ui:w-full ui:max-w-[760px] ui:flex-col ui:gap-8 ui:px-6 ui:py-12">
  <header class="ui:flex ui:flex-col ui:gap-4">
    {#if postsHref}
      <a href={postsHref} class={cn(t.eyebrow, 'ui:no-underline ui:hover:underline')}>{ctx.label('backToPosts')}</a>
    {/if}
    <h1 class={cn(t.title, 'ui:text-4xl ui:@[768px]:text-5xl')}>{title}</h1>
    <p class="ui:m-0 ui:flex ui:flex-wrap ui:gap-x-3 ui:gap-y-1 ui:text-sm ui:text-[var(--landing-fg-faint)]">
      {#if authorName}<span>{ctx.label('postBy')} {authorName}</span>{/if}
      {#if formattedDate}<time datetime={publishedAt}>{formattedDate}</time>{/if}
      {#if readMinutes}<span>{ctx.label('readTime', readMinutes)}</span>{/if}
    </p>
    {#if tags.length > 0}
      <ul class="ui:m-0 ui:flex ui:list-none ui:flex-wrap ui:gap-2 ui:p-0">
        {#each tags as tag (tag.slug)}
          <li class={t.chip}>{tag.name}</li>
        {/each}
      </ul>
    {/if}
  </header>

  {#if cover}
    <img src={cover.url} alt={cover.alt} class={cn(t.media, 'ui:block ui:aspect-[16/9] ui:w-full ui:object-cover')} />
  {/if}

  <div class={proseClass}>
    {@html bodyHtml}
  </div>

  {#if related.length > 0}
    <section class={cn(t.rule, 'ui:flex ui:flex-col ui:gap-5 ui:pt-8')} aria-labelledby="related-posts-heading">
      <h2 id="related-posts-heading" class={cn(t.title, 'ui:text-2xl')}>{ctx.label('relatedPosts')}</h2>
      <ul class="ui:m-0 ui:grid ui:list-none ui:grid-cols-1 ui:gap-4 ui:p-0 ui:@[700px]:grid-cols-3">
        {#each related as post (post.id)}
          {@const href = ctx.href({ kind: 'post', value: post.slug })}
          <li class={cn(t.card, 'ui:p-0 ui:overflow-hidden')}>
            {#if post.cover}
              <img
                src={post.cover}
                alt=""
                loading="lazy"
                class="ui:block ui:aspect-[16/10] ui:w-full ui:object-cover"
              />
            {/if}
            <div class="ui:flex ui:flex-col ui:gap-2 ui:p-4">
              <h3 class={cn(t.cardTitle, 'ui:text-base')}>
                <a {href} class="ui:text-inherit ui:no-underline ui:hover:underline">{post.title}</a>
              </h3>
              {#if post.readMinutes}
                <p class="ui:m-0 ui:text-xs ui:text-[var(--landing-fg-faint)]">
                  {ctx.label('readTime', post.readMinutes)}
                </p>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</article>
