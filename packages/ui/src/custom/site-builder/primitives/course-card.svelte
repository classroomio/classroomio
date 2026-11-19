<script lang="ts">
  import type { TSiteCourseQuery } from '@cio/utils/validation/site';
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import { getCourseCoverImage } from '../../org-landing-page/landing-page-utils';
  import SiteIcon from './site-icon.svelte';
  import type { SiteCourseItem } from '../types';

  interface Props {
    course: SiteCourseItem;
    fields?: TSiteCourseQuery['fields'];
    ctaLabel?: string;
    layout?: 'card' | 'row';
  }

  let { course, fields = ['image', 'tag', 'description'], ctaLabel, layout = 'card' }: Props = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const href = $derived.by(() => {
    if (ctx.disableLinks) return undefined;

    return course.link || (course.slug ? ctx.href({ kind: 'course', value: course.slug }) : undefined);
  });
  const show = (field: TSiteCourseQuery['fields'][number]) => fields.includes(field);
  const tagNames = $derived(
    course.chips && course.chips.length > 0 ? course.chips : (course.tags ?? []).map((tag) => tag.name)
  );
  const price = $derived.by(() => {
    if (course.price) return course.price;
    if (!course.cost) return ctx.label('free');

    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: course.currency || 'USD',
      maximumFractionDigits: 0
    }).format(course.cost);
  });
  const lessons = $derived(course.lessonCount ? course.lessonCount + ' lessons' : undefined);
  const duration = $derived(course.duration ?? lessons);
</script>

<article
  class={cn(
    t.card,
    'ui:flex ui:h-full ui:overflow-hidden ui:p-0',
    layout === 'row' ? 'ui:flex-col ui:@[640px]:flex-row' : 'ui:flex-col'
  )}
>
  {#if show('image')}
    <div
      class={cn(
        'ui:shrink-0 ui:overflow-hidden ui:bg-[var(--landing-bg-section)]',
        layout === 'row' ? 'ui:@[640px]:w-56' : ''
      )}
    >
      <img
        src={getCourseCoverImage(course)}
        alt=""
        loading="lazy"
        class={cn(
          'ui:block ui:w-full ui:object-cover',
          layout === 'row' ? 'ui:h-full ui:min-h-36' : 'ui:aspect-[16/10]'
        )}
      />
    </div>
  {/if}
  <div class="ui:flex ui:flex-1 ui:flex-col ui:gap-3 ui:p-5">
    {#if show('tag') && (course.tags?.[0] || course.typeLabel)}
      <p class={cn(t.eyebrow, 'ui:text-[var(--landing-accent)]')}>{course.tags?.[0]?.name ?? course.typeLabel}</p>
    {/if}
    <h3 class={cn(t.cardTitle, 'ui:text-lg')}>
      {#if href}<a {href} class="ui:text-inherit ui:no-underline ui:hover:underline">{course.title}</a
        >{:else}{course.title}{/if}
    </h3>
    {#if show('description') && course.description}
      <p class={cn(t.body, 'ui:m-0 ui:line-clamp-3')}>{course.description}</p>
    {/if}
    {#if show('chips') && tagNames.length > 0}
      <ul class="ui:m-0 ui:flex ui:list-none ui:flex-wrap ui:gap-1.5 ui:p-0">
        {#each tagNames.slice(0, 4) as name (name)}<li class={t.chip}>{name}</li>{/each}
      </ul>
    {/if}
    <div
      class="ui:mt-auto ui:flex ui:flex-wrap ui:items-center ui:gap-x-4 ui:gap-y-1 ui:pt-2 ui:text-xs ui:text-[var(--landing-fg-muted)]"
    >
      {#if show('duration') && duration}<span class="ui:inline-flex ui:items-center ui:gap-1"
          ><SiteIcon name="clock" class="ui:size-3.5" />{duration}</span
        >{/if}
      {#if show('level') && course.level}<span>{course.level}</span>{/if}
      {#if show('rating') && course.rating}<span class="ui:inline-flex ui:items-center ui:gap-1"
          ><SiteIcon name="star" class="ui:size-3.5" />{course.rating.toFixed(1)}</span
        >{/if}
      {#if show('price')}<span class="ui:ml-auto ui:text-sm ui:font-semibold ui:text-[var(--landing-fg)]">{price}</span
        >{/if}
    </div>
    {#if href && ctaLabel}
      <a
        {href}
        class="ui:inline-flex ui:items-center ui:gap-1 ui:text-sm ui:font-medium ui:text-[var(--landing-accent)] ui:no-underline ui:hover:underline"
      >
        {ctaLabel}
        <SiteIcon name="arrow-right" class="ui:size-4" />
      </a>
    {/if}
  </div>
</article>
