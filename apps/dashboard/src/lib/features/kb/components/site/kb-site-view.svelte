<script lang="ts">
  import type { Snippet } from 'svelte';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
  import { LandingButton, LearnerMenu } from '@cio/ui/custom/org-landing-page';
  import type { LandingLearnerAccount, LandingNavAuthAction } from '@cio/ui/custom/org-landing-page/types';
  import type { TKbSiteSettings } from '@cio/utils/validation/kb';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { pickDefaultKbPageEmoji } from '../../utils/kb-page-emoji';
  import { kbPageCoverUrl } from '../../utils/kb-page-covers';
  import MessageCircleIcon from '@lucide/svelte/icons/message-circle';
  import {
    buildKbSiteIndex,
    buildKbSiteThemeStyle,
    countKbSiteDescendants,
    flattenKbSiteDescendants,
    flattenKbSiteIndex,
    getKbSitePath,
    getKbSiteSiblings,
    getKbSiteTopicColor,
    getKbSiteSummary,
    resolveKbSiteTheme,
    type KbSiteNode,
    type KbSitePageItem
  } from '../../utils/kb-site-utils';
  import KbSiteBreadcrumbs from './kb-site-breadcrumbs.svelte';
  import KbSiteSearch from './kb-site-search.svelte';
  import KbSiteTree from './kb-site-tree.svelte';

  type Props = {
    orgName: string;
    siteName: string;
    logoUrl?: string | null;
    settings: TKbSiteSettings;
    landingTheme: string | null;
    pages: KbSitePageItem[];
    currentSlug?: string | null;
    coverUrl?: string | null;
    articleHasContent?: boolean;
    authAction?: LandingNavAuthAction;
    learnerAccount?: LandingLearnerAccount;
    footer?: Snippet;
    article?: Snippet;
    class?: string;
  };

  let {
    orgName,
    siteName,
    logoUrl = null,
    settings,
    landingTheme,
    pages,
    currentSlug = null,
    coverUrl = null,
    articleHasContent = true,
    authAction,
    learnerAccount,
    footer,
    article,
    class: className = ''
  }: Props = $props();

  const index = $derived(buildKbSiteIndex(pages));
  const current = $derived(currentSlug ? (index.bySlug.get(currentSlug) ?? null) : null);
  const path = $derived(current ? getKbSitePath(index, current.id) : []);
  const ancestors = $derived(path.slice(0, -1).map((node) => ({ title: node.title, slug: node.slug })));
  const readingOrder = $derived(flattenKbSiteIndex(index));
  const themeStyle = $derived(buildKbSiteThemeStyle(settings, landingTheme));
  const siteTheme = $derived(resolveKbSiteTheme(settings, landingTheme));
  const homeSettings = $derived(settings.home);
  const heroImageUrl = $derived(
    homeSettings.hero === 'image' && homeSettings.heroImage ? kbPageCoverUrl(homeSettings.heroImage, 2400) : null
  );
  const greetingName = $derived(
    homeSettings.greeting && learnerAccount && !learnerAccount.loading
      ? (learnerAccount.fullname.trim().split(/\s+/)[0] ?? '')
      : ''
  );

  const HERO_GRADIENT =
    'radial-gradient(60% 80% at 15% 0%, color-mix(in oklab, var(--landing-accent) 22%, transparent), transparent 70%), radial-gradient(50% 70% at 90% 100%, color-mix(in oklab, var(--landing-accent) 14%, transparent), transparent 70%), var(--landing-card-soft)';

  let heroSearch = $state<{ searchFor: (term: string) => void }>();
  const layout = $derived(settings.layout);
  const isCollection = $derived(
    !!current && path.length === 1 && current.children.length > 0 && (layout === 'hub' || layout === 'section')
  );
  const currentPosition = $derived(current ? readingOrder.findIndex((node) => node.id === current.id) : -1);
  const previousPage = $derived(currentPosition > 0 ? readingOrder[currentPosition - 1] : null);
  const nextPage = $derived(currentPosition >= 0 ? (readingOrder[currentPosition + 1] ?? null) : null);
  const orgInitials = $derived(
    orgName
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join('')
  );

  function iconFor(node: KbSiteNode) {
    return node.icon ?? pickDefaultKbPageEmoji(node.id);
  }

  function topicColor(node: KbSiteNode) {
    if (!homeSettings.colorfulTopics) return 'var(--landing-accent)';

    const rootId = getKbSitePath(index, node.id)[0]?.id ?? node.id;

    return getKbSiteTopicColor(index.roots.findIndex((root) => root.id === rootId));
  }

  function topicTint(node: KbSiteNode, strength: number) {
    if (!homeSettings.colorfulTopics) return 'var(--landing-card-soft)';

    return `color-mix(in oklab, ${topicColor(node)} ${strength}%, transparent)`;
  }

  function hrefFor(node: KbSiteNode) {
    return `/kb/${node.slug}`;
  }
</script>

{#snippet header()}
  <header
    class="sticky top-0 z-30 border-b border-[var(--landing-border)] bg-[color-mix(in_oklab,var(--landing-card)_90%,transparent)] backdrop-blur-md"
  >
    <div class="mx-auto flex h-16 max-w-7xl items-center gap-4 px-5 @3xl:px-8">
      <a href="/kb" data-kb-link="" class="flex min-w-0 items-center gap-2.5">
        {#if logoUrl}
          <img src={logoUrl} alt="" class="size-7 shrink-0 rounded-md object-cover" />
        {:else}
          <span
            class="flex size-7 shrink-0 items-center justify-center rounded-md bg-[var(--landing-accent)] text-xs font-semibold text-[var(--landing-accent-fg)]"
          >
            {orgInitials}
          </span>
        {/if}
        <span class="truncate text-sm font-semibold">{orgName}</span>
        <span class="h-4 w-px shrink-0 bg-[var(--landing-border)]" aria-hidden="true"></span>
        <span class="shrink-0 text-sm text-[var(--landing-fg-muted)]">{$t('kb.site.help_center')}</span>
      </a>

      <div class="ml-auto flex shrink-0 items-center gap-3">
        {#if current}
          <div class="hidden w-72 @3xl:block"><KbSiteSearch {siteName} {index} pageCount={pages.length} /></div>
        {/if}
        <a
          href="/"
          class="hidden items-center gap-1 text-sm text-[var(--landing-fg-muted)] hover:text-[var(--landing-fg)] @2xl:inline-flex"
        >
          {$t('kb.site.academy_link')}
          <ArrowUpRightIcon class="custom size-3.5" />
        </a>
        {#if authAction}
          <LandingButton
            size="sm"
            href={authAction.href}
            loading={authAction.loading}
            disabled={authAction.disabled}
            aria-label={authAction.label}
          >
            <span class="hidden @md:inline">{authAction.label}</span>
            <ArrowRightIcon class="custom size-3.5" aria-hidden="true" />
          </LandingButton>
        {/if}
        {#if learnerAccount}
          <LearnerMenu account={learnerAccount} {authAction} theme={siteTheme} />
        {/if}
      </div>
    </div>
    {#if current}
      <div class="border-t border-[var(--landing-border)] px-5 py-2 @3xl:hidden">
        <KbSiteSearch {siteName} {index} pageCount={pages.length} />
      </div>
    {/if}
  </header>
{/snippet}

{#snippet pageIcon(node: KbSiteNode, size: string)}
  <span class={cn('leading-none', size)} aria-hidden="true">{iconFor(node)}</span>
{/snippet}

{#snippet emptyState()}
  <div class="mx-auto max-w-xl px-6 py-24 text-center">
    <h2 class="text-xl font-semibold">{$t('kb.site.empty_title')}</h2>
    <p class="mt-2 text-sm text-[var(--landing-fg-muted)]">{$t('kb.site.empty_description')}</p>
  </div>
{/snippet}

{#snippet collectionCards()}
  <div class="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
    {#each index.roots as root (root.id)}
      <a
        href={hrefFor(root)}
        data-kb-link={root.slug}
        class="group relative flex gap-4 overflow-hidden rounded-[max(var(--landing-radius-card),0.75rem)] border border-[var(--landing-border)] bg-[var(--landing-card)] p-5 shadow-[var(--landing-shadow-card)] transition-all hover:-translate-y-0.5 hover:shadow-md"
        style:--kb-topic={topicColor(root)}
      >
        <span class="absolute inset-x-0 top-0 h-1 bg-[var(--kb-topic)] opacity-80"></span>
        <span
          class="flex size-12 shrink-0 items-center justify-center rounded-xl text-2xl transition-transform group-hover:scale-105"
          style:background={topicTint(root, 16)}
        >
          {@render pageIcon(root, 'text-2xl')}
        </span>
        <span class="min-w-0">
          <span class="block font-semibold group-hover:text-[var(--kb-topic)]">{root.title}</span>
          {#if root.excerpt}
            <span class="mt-1 line-clamp-2 block text-sm text-[var(--landing-fg-muted)]"
              >{getKbSiteSummary(root.excerpt)}</span
            >
          {/if}
          <span class="mt-3 block text-xs text-[var(--landing-fg-muted)]">
            {$t('kb.site.article_count', { count: countKbSiteDescendants(root) + 1 })}
          </span>
        </span>
      </a>
    {/each}
  </div>
{/snippet}

{#snippet hero()}
  <section
    class="relative z-10 border-b border-[var(--landing-border)] px-6 py-16 text-center @3xl:py-24"
    class:text-white={heroImageUrl}
    style:background={homeSettings.hero === 'gradient' ? HERO_GRADIENT : 'var(--landing-card-soft)'}
  >
    {#if heroImageUrl}
      <img src={heroImageUrl} alt="" class="absolute inset-0 -z-10 size-full object-cover" />
      <div class="absolute inset-0 -z-10 bg-gradient-to-b from-black/55 to-black/35"></div>
    {/if}
    <h1 class="text-3xl font-semibold tracking-tight @3xl:text-5xl">
      {greetingName ? $t('kb.site.hero_greeting', { name: greetingName }) : $t('kb.site.hero_title')}
    </h1>
    <p class="mt-3 text-base {heroImageUrl ? 'text-white/85' : 'text-[var(--landing-fg-muted)]'}">
      {$t('kb.site.hero_subtitle', { count: pages.length })}
    </p>
    <div class="mt-8 flex justify-center text-left text-[var(--landing-fg)]">
      <KbSiteSearch bind:this={heroSearch} {siteName} {index} pageCount={pages.length} variant="hero" />
    </div>
    {#if homeSettings.popularSearches.length > 0}
      <div class="mx-auto mt-5 flex max-w-xl flex-wrap items-center justify-center gap-2 text-sm">
        <span class={heroImageUrl ? 'text-white/80' : 'text-[var(--landing-fg-muted)]'}>{$t('kb.site.popular')}</span>
        {#each homeSettings.popularSearches as term (term)}
          <button
            type="button"
            class="rounded-full border px-3 py-1 transition-colors {heroImageUrl
              ? 'border-white/40 bg-white/15 text-white hover:bg-white/25'
              : 'border-[var(--landing-border)] bg-[var(--landing-card)] hover:border-[var(--landing-accent)] hover:text-[var(--landing-accent)]'}"
            onclick={() => heroSearch?.searchFor(term)}
          >
            {term}
          </button>
        {/each}
      </div>
    {/if}
  </section>
{/snippet}

{#snippet supportCard()}
  {#if homeSettings.supportUrl}
    <section class="mx-auto mt-6 px-6 @3xl:px-8 {current ? 'max-w-4xl' : 'max-w-6xl'}">
      <div
        class="flex flex-col items-start gap-4 rounded-2xl border border-[var(--landing-border)] p-6 @2xl:flex-row @2xl:items-center"
        style:background={HERO_GRADIENT}
      >
        <span
          class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[var(--landing-button-primary-bg)] text-[var(--landing-button-primary-fg)]"
        >
          <MessageCircleIcon class="custom size-6" />
        </span>
        <div class="min-w-0 flex-1">
          <h2 class="text-lg font-semibold">{$t('kb.site.support_title')}</h2>
          <p class="mt-1 text-sm text-[var(--landing-fg-muted)]">{$t('kb.site.support_description')}</p>
        </div>
        <a
          href={homeSettings.supportUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md bg-[var(--landing-button-primary-bg)] px-5 text-sm font-medium text-[var(--landing-button-primary-fg)] hover:bg-[var(--landing-button-primary-bg-hover)]"
        >
          {$t('kb.site.support_action')}
          <ArrowRightIcon class="custom size-4" />
        </a>
      </div>
    </section>
  {/if}
{/snippet}

{#snippet home()}
  {#if index.roots.length === 0}
    {@render emptyState()}
  {:else if layout === 'page'}
    <div class="mx-auto max-w-3xl px-6 py-14">
      <h1 class="text-3xl font-semibold tracking-tight">{$t('kb.site.help_center')}</h1>
      <div class="mt-6"><KbSiteSearch {siteName} {index} pageCount={pages.length} /></div>
      <ul class="mt-10 flex flex-col gap-8">
        {#each index.roots as root (root.id)}
          <li>
            <a
              href={hrefFor(root)}
              data-kb-link={root.slug}
              class="flex items-center gap-2 font-semibold hover:underline"
            >
              {@render pageIcon(root, 'text-xl')}
              {root.title}
            </a>
            {#if root.children.length > 0}
              <ul class="mt-2 flex flex-col gap-1 border-l border-[var(--landing-border)] pl-4">
                {#each root.children as child (child.id)}
                  <li>
                    <a
                      href={hrefFor(child)}
                      data-kb-link={child.slug}
                      class="text-sm text-[var(--landing-fg-muted)] hover:text-[var(--landing-fg)]"
                    >
                      {child.title}
                    </a>
                  </li>
                {/each}
              </ul>
            {/if}
          </li>
        {/each}
      </ul>
    </div>
  {:else}
    {@render hero()}
    {#if layout === 'docs'}
      <div class="mx-auto flex max-w-7xl gap-10 px-6 py-10 @3xl:px-8">
        <aside class="hidden w-60 shrink-0 @4xl:block">
          <KbSiteTree roots={index.roots} activePath={[]} />
        </aside>
        <div class="min-w-0 flex-1">{@render collectionCards()}</div>
      </div>
    {:else}
      <div class="mx-auto max-w-6xl px-6 py-10 @3xl:px-8">{@render collectionCards()}</div>
    {/if}
  {/if}
{/snippet}

{#snippet titleBlock(node: KbSiteNode, showIcon: boolean)}
  {#if showIcon}
    <div class="mb-3">{@render pageIcon(node, 'text-4xl')}</div>
  {/if}
  <h1 class="text-3xl leading-tight font-semibold tracking-tight">{node.title}</h1>
{/snippet}

{#snippet childLinks(node: KbSiteNode)}
  {#if node.children.length > 0}
    <section class="mt-12 border-t border-[var(--landing-border)] pt-6">
      <h2 class="mb-3 text-xs font-medium tracking-wide text-[var(--landing-fg-muted)] uppercase">
        {$t('kb.public.subpages')}
      </h2>
      <div class="grid gap-2 @2xl:grid-cols-2">
        {#each node.children as child (child.id)}
          <a
            href={hrefFor(child)}
            data-kb-link={child.slug}
            class="flex items-start gap-3 rounded-lg border border-[var(--landing-border)] px-4 py-3 hover:bg-[var(--landing-card-soft)]"
          >
            {@render pageIcon(child, 'text-lg')}
            <span class="min-w-0">
              <span class="block text-sm font-medium">{child.title}</span>
              {#if child.excerpt}
                <span class="line-clamp-1 block text-xs text-[var(--landing-fg-muted)]">{child.excerpt}</span>
              {/if}
            </span>
          </a>
        {/each}
      </div>
    </section>
  {/if}
{/snippet}

{#snippet pager()}
  {#if previousPage || nextPage}
    <nav class="mt-12 grid gap-3 @2xl:grid-cols-2">
      {#if previousPage}
        <a
          href={hrefFor(previousPage)}
          data-kb-link={previousPage.slug}
          class="rounded-lg border border-[var(--landing-border)] px-4 py-3 hover:border-[var(--landing-accent)]"
        >
          <span class="block text-xs text-[var(--landing-fg-muted)]">{$t('kb.site.previous')}</span>
          <span class="block truncate text-sm font-medium">{previousPage.title}</span>
        </a>
      {:else}
        <span></span>
      {/if}
      {#if nextPage}
        <a
          href={hrefFor(nextPage)}
          data-kb-link={nextPage.slug}
          class="rounded-lg border border-[var(--landing-border)] px-4 py-3 text-right hover:border-[var(--landing-accent)]"
        >
          <span class="block text-xs text-[var(--landing-fg-muted)]">{$t('kb.site.next')}</span>
          <span class="block truncate text-sm font-medium">{nextPage.title}</span>
        </a>
      {/if}
    </nav>
  {/if}
{/snippet}

{#snippet sectionSheet(node: KbSiteNode)}
  {@const parent = index.parentOf.get(node.id) ?? null}
  {@const siblings = getKbSiteSiblings(index, node.id)}
  {#if siblings.length > 1}
    <details class="group mt-5 rounded-lg border border-[var(--landing-border)] bg-[var(--landing-card)]">
      <summary class="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm">
        <ChevronRightIcon class="custom size-4 transition-transform group-open:rotate-90" />
        <span class="truncate font-medium">{parent?.title ?? $t('kb.site.help_center')}</span>
        <span class="ml-auto shrink-0 text-xs text-[var(--landing-fg-muted)]">
          {$t('kb.site.article_count', { count: siblings.length })}
        </span>
      </summary>
      <ul class="border-t border-[var(--landing-border)] py-1">
        {#each siblings as sibling (sibling.id)}
          <li>
            <a
              href={hrefFor(sibling)}
              data-kb-link={sibling.slug}
              class="block truncate px-4 py-1.5 text-sm hover:bg-[var(--landing-card-soft)]"
              class:font-medium={sibling.id === node.id}
              class:text-[var(--landing-accent)]={sibling.id === node.id}
            >
              {sibling.title}
            </a>
          </li>
        {/each}
      </ul>
    </details>
  {/if}
{/snippet}

{#snippet crumbs(node: KbSiteNode)}
  <KbSiteBreadcrumbs {ancestors} currentTitle={node.title} style={settings.breadcrumbs} />
{/snippet}

{#snippet body()}
  {#if article}
    <div class="mt-4">{@render article()}</div>
  {/if}
{/snippet}

{#snippet collection(node: KbSiteNode)}
  {@const leaves = node.children.filter((child) => child.children.length === 0)}
  {@const branches = node.children.filter((child) => child.children.length > 0)}
  <div class="mx-auto max-w-4xl px-6 py-10 @3xl:px-8">
    {@render crumbs(node)}
    <div class="mt-6 flex items-start gap-4">
      <span
        class="flex size-16 shrink-0 items-center justify-center rounded-2xl"
        style:background={topicTint(node, 18)}
      >
        {@render pageIcon(node, 'text-4xl')}
      </span>
      <div class="min-w-0">
        <h1 class="text-3xl font-semibold tracking-tight">{node.title}</h1>
        <p class="mt-2 text-sm text-[var(--landing-fg-muted)]">
          {$t('kb.site.article_count', { count: countKbSiteDescendants(node) })}
        </p>
      </div>
    </div>
    {#if articleHasContent}
      {@render body()}
    {/if}
    {#if leaves.length > 0}
      {@render articleList($t('kb.site.articles'), null, leaves)}
    {/if}
    {#each branches as group (group.id)}
      {@render articleList(group.title, group, flattenKbSiteDescendants(group))}
    {/each}
  </div>
{/snippet}

{#snippet articleList(heading: string, group: KbSiteNode | null, rows: KbSiteNode[])}
  <section class="mt-8 overflow-hidden rounded-lg border border-[var(--landing-border)] bg-[var(--landing-card)]">
    <h2 class="border-b border-[var(--landing-border)] px-4 py-3 text-sm font-semibold">
      {#if group}
        <a href={hrefFor(group)} data-kb-link={group.slug} class="inline-flex items-center gap-2 hover:underline">
          {@render pageIcon(group, 'text-base')}
          {heading}
        </a>
      {:else}
        {heading}
      {/if}
    </h2>
    <ul>
      {#each rows as row (row.id)}
        {@const depth = group ? getKbSitePath(index, row.id).length - getKbSitePath(index, group.id).length - 1 : 0}
        <li class="border-b border-[var(--landing-border)] last:border-b-0">
          <a
            href={hrefFor(row)}
            data-kb-link={row.slug}
            class="flex items-center gap-2 py-2.5 pr-4 text-sm hover:bg-[var(--landing-card-soft)]"
            style:padding-left={`${1 + depth}rem`}
          >
            <span class="truncate">{row.title}</span>
            <ChevronRightIcon class="custom ml-auto size-4 shrink-0 text-[var(--landing-fg-muted)]" />
          </a>
        </li>
      {/each}
    </ul>
  </section>
{/snippet}

{#snippet articleView(node: KbSiteNode)}
  {#if layout === 'docs'}
    <div class="mx-auto flex max-w-7xl gap-10 px-6 py-8 @3xl:px-8">
      <aside class="sticky top-6 hidden h-fit max-h-[calc(100vh-3rem)] w-60 shrink-0 overflow-y-auto @4xl:block">
        <KbSiteTree roots={index.roots} activePath={path} />
      </aside>
      <article class="min-w-0 flex-1">
        <details class="group mb-5 rounded-lg border border-[var(--landing-border)] @4xl:hidden">
          <summary class="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm font-medium">
            <ChevronRightIcon class="custom size-4 transition-transform group-open:rotate-90" />
            {$t('kb.site.browse')}
          </summary>
          <div class="border-t border-[var(--landing-border)] p-3">
            <KbSiteTree roots={index.roots} activePath={path} />
          </div>
        </details>
        <div class="max-w-3xl">
          {@render crumbs(node)}
          <div class="mt-6">{@render titleBlock(node, false)}</div>
          {@render body()}
          {@render childLinks(node)}
          {@render pager()}
        </div>
      </article>
    </div>
  {:else if layout === 'section'}
    {@const parent = index.parentOf.get(node.id) ?? null}
    {@const siblings = getKbSiteSiblings(index, node.id)}
    <div class="mx-auto flex max-w-6xl gap-12 px-6 py-8 @3xl:px-8">
      <article class="min-w-0 flex-1">
        {@render crumbs(node)}
        <div class="@3xl:hidden">{@render sectionSheet(node)}</div>
        <div class="mt-6">{@render titleBlock(node, true)}</div>
        {@render body()}
        {@render childLinks(node)}
      </article>
      <aside class="sticky top-6 hidden h-fit w-64 shrink-0 @3xl:block">
        {#if parent}
          <a
            href={hrefFor(parent)}
            data-kb-link={parent.slug}
            class="mb-4 inline-flex items-center gap-1.5 text-sm text-[var(--landing-fg-muted)] hover:text-[var(--landing-fg)]"
          >
            <ArrowUpIcon class="custom size-3.5" />
            {parent.title}
          </a>
        {/if}
        <h2 class="mb-2 text-xs font-medium tracking-wide text-[var(--landing-fg-muted)] uppercase">
          {$t('kb.site.articles_in_section')}
        </h2>
        <ul class="flex flex-col gap-0.5 border-l border-[var(--landing-border)]">
          {#each siblings as sibling (sibling.id)}
            <li>
              <a
                href={hrefFor(sibling)}
                data-kb-link={sibling.slug}
                class="-ml-px block border-l-2 border-transparent py-1.5 pl-3 text-sm hover:text-[var(--landing-fg)]"
                class:border-[var(--landing-accent)]={sibling.id === node.id}
                class:font-medium={sibling.id === node.id}
                class:text-[var(--landing-fg-muted)]={sibling.id !== node.id}
              >
                {sibling.title}
                {#if sibling.children.length > 0}
                  <span class="text-xs text-[var(--landing-fg-muted)]">({countKbSiteDescendants(sibling)})</span>
                {/if}
              </a>
            </li>
          {/each}
        </ul>
      </aside>
    </div>
  {:else if layout === 'page'}
    {#if coverUrl}
      <img src={coverUrl} alt="" class="h-44 w-full object-cover @3xl:h-56" />
    {/if}
    <div class="mx-auto max-w-3xl px-6 pb-8 @3xl:px-8">
      <div class={cn('relative mb-4', coverUrl ? '-mt-8' : 'mt-10')}>{@render pageIcon(node, 'text-6xl')}</div>
      {@render crumbs(node)}
      <div class="mt-4">{@render titleBlock(node, false)}</div>
      {@render body()}
      {@render childLinks(node)}
    </div>
  {:else}
    <div class="mx-auto max-w-3xl px-6 py-8 @3xl:px-8">
      {@render crumbs(node)}
      {#if path.length > 1}
        {@render sectionSheet(node)}
      {/if}
      <div class="mt-6">{@render titleBlock(node, true)}</div>
      {@render body()}
      {@render childLinks(node)}
      {@render pager()}
    </div>
  {/if}
{/snippet}

<div
  class={cn('@container min-h-full bg-[var(--landing-card)] text-[var(--landing-fg)]', className)}
  style={themeStyle}
  data-kb-site-layout={layout}
>
  {@render header()}

  <main class="pb-16">
    {#if !current}
      {@render home()}
    {:else if isCollection}
      {@render collection(current)}
    {:else}
      {@render articleView(current)}
    {/if}
    {@render supportCard()}
  </main>

  {#if footer}
    {@render footer()}
  {/if}
</div>
