<script lang="ts">
  import type { Snippet } from 'svelte';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
  import { LandingButton, LearnerMenu } from '@cio/ui/custom/org-landing-page';
  import type { LandingLearnerAccount, LandingNavAuthAction } from '@cio/ui/custom/org-landing-page/types';
  import type { TKbSiteHeroStyle, TKbSiteSettings } from '@cio/utils/validation/kb';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { pickDefaultKbPageEmoji } from '../../utils/kb-page-emoji';
  import { kbPageCoverUrl } from '../../utils/kb-page-covers';
  import MessageCircleIcon from '@lucide/svelte/icons/message-circle';
  import SearchIcon from '@lucide/svelte/icons/search';
  import SparklesIcon from '@lucide/svelte/icons/sparkles';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import type { PageOutlineItem } from '@cio/ui';
  import {
    buildKbSiteIndex,
    buildKbSiteThemeStyle,
    countKbSiteDescendants,
    flattenKbSiteDescendants,
    flattenKbSiteRoots,
    getKbSitePath,
    getKbSiteNavigationRoots,
    getKbSiteTopicColor,
    getKbSiteSpacePath,
    getKbSiteSummary,
    listKbSiteSpaceSections,
    resolveKbSiteTheme,
    type KbSiteNode,
    type KbSitePageItem,
    type KbSiteSpace
  } from '../../utils/kb-site-utils';
  import KbSiteBreadcrumbs from './kb-site-breadcrumbs.svelte';
  import KbSiteSearch from './kb-site-search.svelte';
  import KbSiteSearchPalette from './kb-site-search-palette.svelte';
  import KbSiteToc from './kb-site-toc.svelte';
  import KbSiteTree from './kb-site-tree.svelte';
  import KbSiteMemberNote from './kb-site-member-note.svelte';
  import KbSiteHeroBackground from './kb-site-hero-background.svelte';
  import { getKbSilkFallback } from '../../utils/kb-site-silk-presets';
  import LockIcon from '@lucide/svelte/icons/lock';

  type Props = {
    orgName: string;
    siteName: string;
    logoUrl?: string | null;
    settings: TKbSiteSettings;
    landingTheme: string | null;
    pages: KbSitePageItem[];
    spaces?: KbSiteSpace[];
    basePath: string;
    popularPageIds?: string[];
    memberSpaceIds?: string[];
    lockedPageCount?: number;
    outline?: PageOutlineItem[];
    shortcuts?: boolean;
    currentSlug?: string | null;
    currentSpaceSlug?: string | null;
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
    spaces = [],
    basePath,
    popularPageIds = [],
    memberSpaceIds = [],
    lockedPageCount = 0,
    outline = [],
    shortcuts = true,
    currentSlug = null,
    currentSpaceSlug = null,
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
  const spaceSections = $derived(listKbSiteSpaceSections(index, spaces));
  const groupsBySpace = $derived(spaceSections.length > 1);
  const navigationRoots = $derived(current ? getKbSiteNavigationRoots(index, spaceSections, current.id) : index.roots);
  const readingOrder = $derived(flattenKbSiteRoots(navigationRoots));
  const currentSpace = $derived(
    !current && currentSpaceSlug ? (spaces.find((space) => space.slug === currentSpaceSlug) ?? null) : null
  );
  const currentSpaceRoots = $derived(
    currentSpace ? index.roots.filter((root) => root.spaceId === currentSpace.id) : []
  );
  const articleSpace = $derived(
    groupsBySpace && current ? (spaces.find((space) => space.id === current.spaceId) ?? null) : null
  );
  const articleSpaceCrumb = $derived(
    articleSpace
      ? { title: articleSpace.name, href: getKbSiteSpacePath(basePath, articleSpace.slug), slug: articleSpace.slug }
      : null
  );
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

  const HERO_BACKGROUNDS: Record<Exclude<TKbSiteHeroStyle, 'silk'>, string> = {
    aurora: 'var(--landing-card)',
    dots: 'linear-gradient(color-mix(in oklab, var(--landing-accent) 7%, var(--landing-card)), var(--landing-card))',
    image: 'var(--landing-card-soft)'
  };
  const SUPPORT_TONE = '#10b981';
  const PREVIEW_ARTICLE_COUNT = 3;
  const pathClass =
    'group grid grid-cols-[2rem_1fr] items-center gap-x-3 gap-y-0.5 px-4 py-3.5 text-left transition-colors hover:bg-[color-mix(in_oklab,var(--landing-fg)_2.5%,transparent)]';

  const heroOnDark = $derived(homeSettings.hero === 'silk' || !!heroImageUrl);
  const heroBackground = $derived(
    homeSettings.hero === 'silk' ? getKbSilkFallback(homeSettings.silkPreset) : HERO_BACKGROUNDS[homeSettings.hero]
  );

  let heroSearch = $state<{ searchFor: (term: string) => void }>();
  let paletteOpen = $state(false);
  const siteLabel = $derived(settings.address.name ?? $t('kb.site.help_center'));
  const isMac = $derived(typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform));

  function handleWindowKeydown(event: KeyboardEvent) {
    if (!shortcuts) return;
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;

    event.preventDefault();
    paletteOpen = !paletteOpen;
  }
  const layout = $derived(settings.layout);
  const showsHelpPaths = $derived(!current && !currentSpace && index.roots.length > 0 && layout !== 'page');
  const askAi = $derived(settings.features.askAi);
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

  function isMembersOnly(node: KbSiteNode) {
    if (groupsBySpace || currentSpace) return false;

    return Boolean(node.spaceId) && memberSpaceIds.includes(node.spaceId!);
  }

  function spaceIcon(space: KbSiteSpace) {
    return space.icon ?? '📁';
  }

  function countSpacePages(space: KbSiteSpace) {
    return pages.filter((page) => page.spaceId === space.id).length;
  }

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

  function siblingsOf(node: KbSiteNode) {
    const parent = index.parentOf.get(node.id);

    return parent ? parent.children : navigationRoots;
  }

  function hrefFor(node: KbSiteNode) {
    return `${basePath}/${node.slug}`;
  }
</script>

{#snippet header()}
  <header
    class="sticky top-0 z-30 border-b border-[var(--landing-border)] bg-[color-mix(in_oklab,var(--landing-card)_90%,transparent)] backdrop-blur-md"
  >
    <div class="mx-auto flex h-14 max-w-7xl items-center gap-4 px-5 @3xl:px-8">
      <a href={basePath} data-kb-link="" class="flex min-w-0 items-center gap-2.5">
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
        <span class="shrink-0 text-sm text-[var(--landing-fg-muted)]">{siteLabel}</span>
      </a>

      <div class="hidden flex-1 justify-center @3xl:flex">
        {#if current || currentSpace}
          {@render searchTrigger()}
        {/if}
      </div>

      <div class="ml-auto flex shrink-0 items-center gap-3">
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
    {#if current || currentSpace}
      <div class="border-t border-[var(--landing-border)] px-5 py-2 @3xl:hidden">{@render searchTrigger()}</div>
    {/if}
  </header>
{/snippet}

{#snippet searchTrigger()}
  <button
    type="button"
    class="flex h-8 w-full max-w-sm items-center gap-2 rounded-md border border-[var(--landing-border)] bg-[var(--landing-card)] px-2.5 text-left text-[13px] text-[var(--landing-fg-muted)] transition-colors hover:border-[color-mix(in_oklab,var(--landing-fg)_25%,transparent)]"
    aria-haspopup="dialog"
    onclick={() => (paletteOpen = true)}
  >
    <SearchIcon class="custom size-3.5 shrink-0" />
    <span class="flex-1 truncate">{$t('kb.site.search_placeholder')}</span>
    <kbd class="rounded border border-[var(--landing-border)] px-1 font-sans text-[10px] leading-4">
      {isMac ? '⌘K' : 'Ctrl K'}
    </kbd>
  </button>
{/snippet}

{#snippet pageIcon(node: KbSiteNode, size: string)}
  <span class={cn('leading-none', size)} aria-hidden="true">{iconFor(node)}</span>
{/snippet}

{#snippet membersBadge(node: KbSiteNode)}
  {#if isMembersOnly(node)}
    <span
      class="inline-flex items-center gap-1 rounded-full border border-[var(--landing-border)] px-1.5 py-px text-[11px] font-normal text-[var(--landing-fg-muted)]"
    >
      <LockIcon class="custom size-3" />
      {$t('kb.site.members.badge')}
    </span>
  {/if}
{/snippet}

{#snippet spaceMembersTag(space: KbSiteSpace)}
  {#if space.visibility === 'members'}
    <span
      class="inline-flex items-center gap-1 rounded-full border border-[var(--landing-border)] px-1.5 py-px text-[11px] font-normal tracking-normal text-[var(--landing-fg-muted)]"
    >
      <LockIcon class="custom size-3" />
      {$t('kb.site.members.badge')}
    </span>
  {/if}
{/snippet}

{#snippet spaceHeading(space: KbSiteSpace)}
  {@const spacePath = getKbSiteSpacePath(basePath, space.slug)}
  <div class="mb-3 flex items-center justify-between gap-3">
    <h2 class="flex min-w-0 items-center gap-2 text-base font-semibold tracking-[-0.01em]">
      <span class="text-lg leading-none" aria-hidden="true">{spaceIcon(space)}</span>
      <a href={spacePath} data-kb-space-link={space.slug} class="truncate hover:text-[var(--landing-accent)]"
        >{space.name}</a
      >
      {@render spaceMembersTag(space)}
    </h2>
    <a
      href={spacePath}
      data-kb-space-link={space.slug}
      class="inline-flex shrink-0 items-center gap-1 text-[13px] text-[var(--landing-fg-muted)] hover:text-[var(--landing-fg)]"
    >
      {$t('kb.site.article_count', { count: countSpacePages(space) })}
      <ArrowRightIcon class="custom size-3.5" />
    </a>
  </div>
{/snippet}

{#snippet topicSections()}
  {#if groupsBySpace}
    <div class="flex flex-col gap-10">
      {#each spaceSections as section (section.space.id)}
        <section data-kb-space={section.space.slug}>
          {@render spaceHeading(section.space)}
          {@render topicCards(section.roots)}
        </section>
      {/each}
    </div>
  {:else}
    {@render collectionCards()}
  {/if}
{/snippet}

{#snippet memberNote(extraClass: string)}
  {#if lockedPageCount > 0}
    <div class={extraClass}>
      <KbSiteMemberNote count={lockedPageCount} {orgName} signInHref={authAction?.href ?? null} />
    </div>
  {/if}
{/snippet}

{#snippet emptyState()}
  <div class="mx-auto max-w-xl px-6 py-24 text-center">
    <h2 class="text-xl font-semibold">{$t('kb.site.empty_title')}</h2>
    <p class="mt-2 text-sm text-[var(--landing-fg-muted)]">{$t('kb.site.empty_description')}</p>
  </div>
{/snippet}

{#snippet collectionCards()}
  <div class="mb-3.5 flex items-baseline justify-between gap-3">
    <h2 class="text-xs font-medium tracking-[0.06em] text-[var(--landing-fg-muted)] uppercase">
      {$t('kb.site.browse_by_topic')}
    </h2>
    <span class="text-[13px] text-[var(--landing-fg-faint)]"
      >{$t('kb.site.article_count', { count: pages.length })}</span
    >
  </div>
  {@render topicCards(index.roots)}
{/snippet}

{#snippet topicCards(roots: KbSiteNode[])}
  <div class="grid gap-2.5 @2xl:grid-cols-2 @2xl:gap-3 @5xl:grid-cols-3">
    {#each roots as root (root.id)}
      {@const articleCount = countKbSiteDescendants(root)}
      <div
        class="flex flex-col overflow-hidden rounded-2xl border border-[var(--landing-border)] bg-[var(--landing-card)] transition-colors hover:border-[color-mix(in_oklab,var(--kb-topic)_40%,var(--landing-border))]"
        style:--kb-topic={topicColor(root)}
      >
        <a
          href={hrefFor(root)}
          data-kb-link={root.slug}
          class="group block px-3.5 pt-3.5 pb-2.5 @2xl:px-4.5 @2xl:pt-4.5 @2xl:pb-3.5"
        >
          <span class="flex flex-wrap items-center gap-2">
            {@render pageIcon(root, 'text-lg')}
            <span class="text-[15px] font-medium tracking-[-0.01em] group-hover:text-[var(--kb-topic)]"
              >{root.title}</span
            >
            {@render membersBadge(root)}
          </span>
          {#if root.excerpt}
            <span
              class="mt-1.5 line-clamp-1 block text-[13px] leading-normal text-[var(--landing-fg-muted)] @2xl:line-clamp-2 @2xl:min-h-[39px]"
              >{getKbSiteSummary(root.excerpt)}</span
            >
          {/if}
        </a>
        {#if root.children.length > 0}
          <div
            class="mx-2 mt-auto mb-2 rounded-xl px-2.5 pt-2.5"
            style:background="color-mix(in oklab, var(--kb-topic) 5%, color-mix(in oklab, var(--landing-fg) 3%,
            var(--landing-card)))"
          >
            <div
              class="overflow-hidden rounded-t-[10px] border border-b-0 border-[var(--landing-border)] bg-[var(--landing-card)]"
            >
              <div
                class="flex items-center justify-between border-b border-[var(--landing-border-soft)] bg-[color-mix(in_oklab,var(--landing-fg)_2%,var(--landing-card))] px-2.5 py-1.5 text-[11.5px] text-[var(--landing-fg-muted)]"
              >
                <span class="font-medium text-[var(--landing-fg)]">{$t('kb.site.articles')}</span>
                <span>{$t('kb.site.article_count', { count: articleCount })}</span>
              </div>
              <ul class="p-1">
                {#each root.children.slice(0, PREVIEW_ARTICLE_COUNT) as child (child.id)}
                  <li>
                    <a
                      href={hrefFor(child)}
                      data-kb-link={child.slug}
                      class="group flex h-7.5 items-center gap-2 rounded-md px-2 text-[13px] transition-colors hover:bg-[color-mix(in_oklab,var(--kb-topic)_8%,transparent)]"
                    >
                      <FileTextIcon
                        class="custom size-3.5 shrink-0 text-[var(--landing-fg-faint)] group-hover:text-[var(--kb-topic)]"
                      />
                      <span class="min-w-0 flex-1 truncate">{child.title}</span>
                      <ChevronRightIcon
                        class="custom size-3.5 shrink-0 text-[var(--kb-topic)] opacity-0 transition-opacity group-hover:opacity-100"
                      />
                    </a>
                  </li>
                {/each}
                <li>
                  <a
                    href={hrefFor(root)}
                    data-kb-link={root.slug}
                    class="flex h-7.5 items-center gap-2 rounded-md px-2 text-[13px] font-medium text-[var(--kb-topic)] transition-colors hover:bg-[color-mix(in_oklab,var(--kb-topic)_8%,transparent)]"
                  >
                    <ArrowRightIcon class="custom size-3.5 shrink-0" />
                    <span class="truncate">{$t('kb.site.view_all_articles', { count: articleCount })}</span>
                  </a>
                </li>
              </ul>
            </div>
          </div>
        {/if}
      </div>
    {/each}
  </div>
{/snippet}

{#snippet hero()}
  <section
    class={cn(
      'relative isolate z-10 px-4 pt-11 pb-9 text-center @3xl:px-6 @3xl:pt-18 @3xl:pb-14',
      heroOnDark && 'text-white',
      homeSettings.hero === 'silk' && 'mx-2 mt-2 rounded-[18px] @3xl:mx-3 @3xl:mt-3 @3xl:rounded-3xl'
    )}
    style:--kb-accent-text="color-mix(in oklab, var(--landing-accent) 75%, var(--landing-fg))"
    data-kb-hero={homeSettings.hero}
  >
    <div class="absolute inset-0 -z-10 overflow-hidden rounded-[inherit]" style:background={heroBackground}>
      {#if heroImageUrl}
        <img src={heroImageUrl} alt="" class="absolute inset-0 -z-10 size-full object-cover" />
        <div class="absolute inset-0 -z-10 bg-gradient-to-b from-black/55 to-black/35"></div>
      {:else if homeSettings.hero !== 'image'}
        <KbSiteHeroBackground
          hero={homeSettings.hero}
          silkPreset={homeSettings.silkPreset}
          accentKey={`${siteTheme}:${settings.accent}`}
        />
      {/if}
    </div>
    <span
      class={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-medium',
        heroOnDark
          ? 'border-white/30 bg-white/15 text-white'
          : 'border-[color-mix(in_oklab,var(--landing-accent)_14%,transparent)] bg-[color-mix(in_oklab,var(--landing-card)_65%,transparent)] text-[var(--kb-accent-text)]'
      )}
    >
      {siteLabel}
    </span>
    <h1
      class="mx-auto mt-3.5 max-w-3xl text-[34px] leading-[1.05] font-semibold tracking-[-0.035em] text-balance @3xl:text-[52px]"
    >
      {greetingName ? $t('kb.site.hero_greeting', { name: greetingName }) : $t('kb.site.hero_title')}
    </h1>
    <p
      class="mt-3 text-[15px] text-balance @3xl:text-[17px] {heroOnDark
        ? 'text-white/85'
        : 'text-[color-mix(in_oklab,var(--landing-fg)_72%,transparent)]'}"
    >
      {$t('kb.site.hero_subtitle', { count: pages.length })}
    </p>
    <div class="mx-auto mt-7 flex max-w-[560px] justify-center text-left text-[var(--landing-fg)]">
      <KbSiteSearch
        bind:this={heroSearch}
        {siteName}
        {index}
        {basePath}
        {spaceSections}
        pageCount={pages.length}
        {askAi}
        {orgName}
        variant="hero"
      />
    </div>
    {#if homeSettings.popularSearches.length > 0}
      <div class="mx-auto mt-3.5 flex max-w-[560px] flex-wrap items-center justify-center gap-1.5 text-[13px]">
        <span class={heroOnDark ? 'text-white/85' : 'text-[color-mix(in_oklab,var(--landing-fg)_72%,transparent)]'}
          >{$t('kb.site.popular')}</span
        >
        {#each homeSettings.popularSearches as term (term)}
          <button
            type="button"
            class="rounded-full border px-2.5 py-0.5 transition-colors {heroOnDark
              ? 'border-white/30 bg-white/12 text-white hover:bg-white/22'
              : 'border-[var(--landing-border)] bg-[var(--landing-card)] hover:border-[var(--landing-accent)] hover:text-[var(--landing-accent)]'}"
            onclick={() => heroSearch?.searchFor(term)}
          >
            {term}
          </button>
        {/each}
      </div>
    {/if}
    {@render helpPaths()}
  </section>
{/snippet}

{#snippet helpPaths()}
  {#if askAi || homeSettings.supportUrl}
    <div
      class={cn(
        'mx-auto mt-5 grid max-w-[560px] overflow-hidden rounded-xl border bg-[var(--landing-card)] text-left text-[var(--landing-fg)]',
        heroOnDark ? 'border-transparent' : 'border-[color-mix(in_oklab,var(--landing-fg)_12%,transparent)]',
        askAi && homeSettings.supportUrl && '@xl:grid-cols-2'
      )}
    >
      {#if askAi}
        <button
          type="button"
          class={pathClass}
          style:--kb-tone="var(--kb-accent-text)"
          onclick={() => (paletteOpen = true)}
        >
          {@render pathBody(SparklesIcon, $t('kb.site.paths.ask_title'), $t('kb.site.paths.ask_description'))}
        </button>
      {/if}
      {#if homeSettings.supportUrl}
        <a
          href={homeSettings.supportUrl}
          target="_blank"
          rel="noopener noreferrer"
          class={cn(pathClass, askAi && 'border-t border-[var(--landing-border)] @xl:border-t-0 @xl:border-l')}
          style:--kb-tone={SUPPORT_TONE}
        >
          {@render pathBody(
            MessageCircleIcon,
            $t('kb.site.support_action'),
            $t('kb.site.paths.support_description', { name: orgName })
          )}
        </a>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet pathBody(Icon: typeof SparklesIcon, title: string, description: string)}
  <span
    class="row-span-2 flex size-8 items-center justify-center rounded-lg border border-[var(--landing-border)] bg-[var(--landing-card)] text-[var(--kb-tone)]"
  >
    <Icon class="custom size-4" />
  </span>
  <span class="flex items-center gap-1 text-sm font-medium">
    {title}
    <ArrowRightIcon
      class="custom size-3.5 text-[var(--landing-fg-faint)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--kb-tone)]"
    />
  </span>
  <span class="truncate text-[12.5px] text-[var(--landing-fg-muted)]">{description}</span>
{/snippet}

{#snippet supportCard()}
  {#if homeSettings.supportUrl && !showsHelpPaths}
    <section class="mx-auto mt-6 max-w-4xl px-6 @3xl:px-8">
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

{#snippet pageList(roots: KbSiteNode[])}
  <ul class="flex flex-col gap-8">
    {#each roots as root (root.id)}
      <li>
        <a href={hrefFor(root)} data-kb-link={root.slug} class="flex items-center gap-2 font-semibold hover:underline">
          {@render pageIcon(root, 'text-xl')}
          {root.title}
          {@render membersBadge(root)}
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
{/snippet}

{#snippet home()}
  {#if index.roots.length === 0}
    {@render emptyState()}
  {:else if layout === 'page'}
    <div class="mx-auto max-w-3xl px-6 py-14">
      <h1 class="text-3xl font-semibold tracking-tight">{siteLabel}</h1>
      <div class="mt-6">
        <KbSiteSearch {siteName} {index} {basePath} {spaceSections} pageCount={pages.length} {askAi} {orgName} />
      </div>
      <div class="mt-10">
        {#if groupsBySpace}
          <div class="flex flex-col gap-12">
            {#each spaceSections as section (section.space.id)}
              <section data-kb-space={section.space.slug}>
                {@render spaceHeading(section.space)}
                {@render pageList(section.roots)}
              </section>
            {/each}
          </div>
        {:else}
          {@render pageList(index.roots)}
        {/if}
      </div>
      {@render memberNote('mt-10')}
    </div>
  {:else}
    {@render hero()}
    {#if layout === 'docs'}
      <div class="mx-auto flex max-w-7xl gap-10 px-6 py-10 @3xl:px-8">
        <aside class="hidden w-60 shrink-0 @4xl:block">
          <KbSiteTree roots={index.roots} activePath={[]} {basePath} />
          {@render memberNote('mt-4')}
        </aside>
        <div class="min-w-0 flex-1">
          {@render topicSections()}
          {@render memberNote('mt-6 @4xl:hidden')}
        </div>
      </div>
    {:else}
      <div class="mx-auto max-w-6xl px-6 py-10 @3xl:px-8">
        {@render topicSections()}
        {@render memberNote('mt-6')}
      </div>
    {/if}
  {/if}
{/snippet}

{#snippet titleBlock(node: KbSiteNode, showIcon: boolean)}
  {#if showIcon}
    <div class="mb-2">{@render pageIcon(node, 'text-3xl')}</div>
  {/if}
  <h1 class="text-[28px] leading-tight font-semibold tracking-tight">{node.title}</h1>
{/snippet}

{#snippet childLinks(node: KbSiteNode)}
  {#if node.children.length > 0}
    <section class="mt-10 border-t border-[var(--landing-border)] pt-5">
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
    <nav class="mt-10 grid gap-3 @2xl:grid-cols-2">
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
  {@const siblings = siblingsOf(node)}
  {#if siblings.length > 1}
    <details class="group mt-5 rounded-lg border border-[var(--landing-border)] bg-[var(--landing-card)]">
      <summary class="flex list-none items-center gap-2 px-4 py-2.5 text-sm">
        <ChevronRightIcon class="custom size-4 transition-transform group-open:rotate-90" />
        <span class="truncate font-medium">{parent?.title ?? siteLabel}</span>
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
  <KbSiteBreadcrumbs
    {ancestors}
    currentTitle={node.title}
    style={settings.breadcrumbs}
    {basePath}
    rootLabel={siteLabel}
    space={articleSpaceCrumb}
  />
{/snippet}

{#snippet spacePage(space: KbSiteSpace)}
  <div class="mx-auto max-w-6xl px-6 py-8 @3xl:px-8" data-kb-space={space.slug}>
    <KbSiteBreadcrumbs
      ancestors={[]}
      currentTitle={space.name}
      style={settings.breadcrumbs}
      {basePath}
      rootLabel={siteLabel}
    />
    <div class="mt-5 mb-7 flex items-center gap-3.5">
      <span
        class="flex size-12 shrink-0 items-center justify-center rounded-xl border border-[var(--landing-border)] bg-[var(--landing-card-soft)] text-2xl leading-none"
        aria-hidden="true">{spaceIcon(space)}</span
      >
      <div class="min-w-0">
        <h1 class="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
          {space.name}
          {@render spaceMembersTag(space)}
        </h1>
        <p class="mt-0.5 text-[13px] text-[var(--landing-fg-muted)]">
          {$t('kb.site.article_count', { count: countSpacePages(space) })}
        </p>
      </div>
    </div>
    {#if currentSpaceRoots.length > 0}
      {@render topicCards(currentSpaceRoots)}
    {:else}
      <p
        class="rounded-lg border border-dashed border-[var(--landing-border)] px-4 py-8 text-center text-sm text-[var(--landing-fg-muted)]"
      >
        {$t('kb.site.space_empty')}
      </p>
    {/if}
  </div>
{/snippet}

{#snippet body()}
  {#if article}
    <div class="mt-2">{@render article()}</div>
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

{#snippet tocColumn()}
  {#if outline.length > 0}
    <aside class="sticky top-20 hidden h-fit max-h-[calc(100vh-6rem)] w-52 shrink-0 overflow-y-auto @6xl:block">
      <KbSiteToc items={outline} />
    </aside>
  {/if}
{/snippet}

{#snippet articleView(node: KbSiteNode)}
  {#if layout === 'docs'}
    <div class="mx-auto flex max-w-7xl gap-10 px-6 py-6 @3xl:px-8">
      <aside class="sticky top-20 hidden h-fit max-h-[calc(100vh-6rem)] w-56 shrink-0 overflow-y-auto @4xl:block">
        <KbSiteTree roots={navigationRoots} activePath={path} {basePath} />
        {@render memberNote('mt-4')}
      </aside>
      <article class="min-w-0 flex-1">
        <details class="group mb-4 rounded-lg border border-[var(--landing-border)] @4xl:hidden">
          <summary class="flex list-none items-center gap-2 px-4 py-2 text-sm font-medium">
            <ChevronRightIcon class="custom size-4 transition-transform group-open:rotate-90" />
            {$t('kb.site.browse')}
          </summary>
          <div class="border-t border-[var(--landing-border)] p-3">
            <KbSiteTree roots={navigationRoots} activePath={path} {basePath} />
          </div>
        </details>
        <div class="max-w-3xl">
          {@render crumbs(node)}
          <div class="mt-3">{@render titleBlock(node, false)}</div>
          {@render body()}
          {@render childLinks(node)}
          {@render pager()}
        </div>
      </article>
      {@render tocColumn()}
    </div>
  {:else if layout === 'section'}
    {@const parent = index.parentOf.get(node.id) ?? null}
    {@const siblings = siblingsOf(node)}
    <div class="mx-auto flex max-w-6xl gap-12 px-6 py-6 @3xl:px-8">
      <article class="min-w-0 flex-1">
        {@render crumbs(node)}
        <div class="@3xl:hidden">{@render sectionSheet(node)}</div>
        <div class="mt-3">{@render titleBlock(node, true)}</div>
        {@render body()}
        {@render childLinks(node)}
      </article>
      <aside class="sticky top-20 hidden h-fit w-60 shrink-0 @3xl:block">
        {#if outline.length > 0}
          <div class="mb-6"><KbSiteToc items={outline} /></div>
        {/if}
        {#if parent}
          <a
            href={hrefFor(parent)}
            data-kb-link={parent.slug}
            class="mb-3 inline-flex items-center gap-1.5 text-[13px] text-[var(--landing-fg-muted)] hover:text-[var(--landing-fg)]"
          >
            <ArrowUpIcon class="custom size-3.5" />
            {parent.title}
          </a>
        {/if}
        <h2 class="mb-2 text-xs font-semibold text-[var(--landing-fg)]">
          {$t('kb.site.articles_in_section')}
        </h2>
        <ul class="flex flex-col border-l border-[var(--landing-border)]">
          {#each siblings as sibling (sibling.id)}
            <li>
              <a
                href={hrefFor(sibling)}
                data-kb-link={sibling.slug}
                class="-ml-px block border-l border-transparent py-1 pl-3 text-[13px] hover:text-[var(--landing-fg)]"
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
      <img src={coverUrl} alt="" class="h-40 w-full object-cover @3xl:h-52" />
    {/if}
    <div class="mx-auto flex max-w-6xl gap-12 px-6 pb-8 @3xl:px-8">
      <div class="mx-auto max-w-3xl min-w-0 flex-1">
        <div class={cn('relative mb-3', coverUrl ? '-mt-8' : 'mt-8')}>{@render pageIcon(node, 'text-5xl')}</div>
        {@render crumbs(node)}
        <div class="mt-3">{@render titleBlock(node, false)}</div>
        {@render body()}
        {@render childLinks(node)}
      </div>
      {#if outline.length > 0}
        <div class="pt-10">{@render tocColumn()}</div>
      {/if}
    </div>
  {:else}
    <div class="mx-auto flex max-w-6xl gap-12 px-6 py-6 @3xl:px-8">
      <div class="mx-auto max-w-3xl min-w-0 flex-1">
        {@render crumbs(node)}
        {#if path.length > 1}
          {@render sectionSheet(node)}
        {/if}
        <div class="mt-4">{@render titleBlock(node, true)}</div>
        {@render body()}
        {@render childLinks(node)}
        {@render pager()}
      </div>
      {@render tocColumn()}
    </div>
  {/if}
{/snippet}

<svelte:window onkeydown={handleWindowKeydown} />

<div
  class={cn('@container flex min-h-full flex-col bg-[var(--landing-card)] text-[var(--landing-fg)]', className)}
  style={themeStyle}
  data-kb-site-layout={layout}
>
  {@render header()}

  <main class="flex-1 pb-16">
    {#if currentSpace}
      {@render spacePage(currentSpace)}
    {:else if !current}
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

  <KbSiteSearchPalette
    bind:open={paletteOpen}
    {siteName}
    {index}
    {basePath}
    {popularPageIds}
    {spaceSections}
    {askAi}
    {orgName}
  />
</div>
