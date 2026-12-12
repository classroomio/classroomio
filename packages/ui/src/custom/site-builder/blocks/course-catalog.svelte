<script lang="ts">
  import { cn } from '../../../tools';
  import LandingButton from '../../org-landing-page/landing-button.svelte';
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import CourseList from '../primitives/course-list.svelte';
  import SiteIcon from '../primitives/site-icon.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props, variant }: SiteBlockProps<'course-catalog'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const data = $derived(ctx.dataFor(id));
  const catalog = $derived(data.catalog);
  const courses = $derived(data.courses ?? []);
  const filters = $derived(props.filters ?? []);
  const query = $derived(catalog?.query ?? {});

  function pageHref(page: number): string {
    const params = new URLSearchParams();
    if (query.search) params.set('q', query.search);
    if (query.type) params.set('type', query.type);
    if (query.pricing) params.set('pricing', query.pricing);
    if (query.tag) params.set('tag', query.tag);
    params.set('page', String(page));

    return (catalog?.action ?? '') + '?' + params.toString();
  }
</script>

<div class="ui:flex ui:flex-col ui:gap-8">
  {#if filters.length > 0}
    <form method="GET" action={catalog?.action} class="ui:flex ui:flex-wrap ui:items-end ui:gap-3">
      {#if filters.includes('search')}
        <label
          class="ui:flex ui:min-w-56 ui:flex-1 ui:flex-col ui:gap-1.5 ui:text-xs ui:text-[var(--landing-fg-muted)]"
        >
          <span class="ui:sr-only">{ctx.label('catalogSearch')}</span>
          <input
            type="search"
            name="q"
            value={query.search ?? ''}
            placeholder={ctx.label('catalogSearch')}
            class={t.input}
          />
        </label>
      {/if}
      {#if filters.includes('type') && (catalog?.types ?? []).length > 0}
        <select name="type" aria-label={ctx.label('catalogAllTypes')} class={cn(t.input, 'ui:w-auto')}>
          <option value="">{ctx.label('catalogAllTypes')}</option>
          {#each catalog?.types ?? [] as option (option.value)}
            <option value={option.value} selected={query.type === option.value}>{option.label}</option>
          {/each}
        </select>
      {/if}
      {#if filters.includes('pricing')}
        <select name="pricing" aria-label={ctx.label('catalogAllPricing')} class={cn(t.input, 'ui:w-auto')}>
          <option value="">{ctx.label('catalogAllPricing')}</option>
          <option value="free" selected={query.pricing === 'free'}>{ctx.label('catalogFree')}</option>
          <option value="paid" selected={query.pricing === 'paid'}>{ctx.label('catalogPaid')}</option>
        </select>
      {/if}
      {#if filters.includes('tag') && (catalog?.tags ?? []).length > 0}
        <select name="tag" aria-label={ctx.label('catalogAllTags')} class={cn(t.input, 'ui:w-auto')}>
          <option value="">{ctx.label('catalogAllTags')}</option>
          {#each catalog?.tags ?? [] as tag (tag.slug)}
            <option value={tag.slug} selected={query.tag === tag.slug}>{tag.name}</option>
          {/each}
        </select>
      {/if}
      <LandingButton type="submit" size="md">{ctx.label('catalogApply')}</LandingButton>
    </form>
  {/if}

  {#if courses.length > 0}
    <CourseList
      {courses}
      {variant}
      ctaLabel={props.ctaLabel}
      fields={['image', 'tag', 'description', 'duration', 'price']}
    />
  {:else}
    <BlockEmpty message={props.emptyMessage?.trim() || ctx.label('emptyCourses')} />
  {/if}

  {#if catalog && catalog.pageCount > 1}
    <nav aria-label="Pagination" class="ui:flex ui:items-center ui:justify-center ui:gap-2">
      {#if catalog.page > 1}
        <a href={pageHref(catalog.page - 1)} class={cn(t.chip, 'ui:no-underline')} aria-label={ctx.label('previous')}>
          <SiteIcon name="chevron-left" class="ui:size-4" />
        </a>
      {/if}
      <span class="ui:text-sm ui:text-[var(--landing-fg-muted)]"
        >{ctx.label('catalogPage', catalog.page)} / {catalog.pageCount}</span
      >
      {#if catalog.page < catalog.pageCount}
        <a href={pageHref(catalog.page + 1)} class={cn(t.chip, 'ui:no-underline')} aria-label={ctx.label('next')}>
          <SiteIcon name="chevron-right" class="ui:size-4" />
        </a>
      {/if}
    </nav>
  {/if}
</div>
