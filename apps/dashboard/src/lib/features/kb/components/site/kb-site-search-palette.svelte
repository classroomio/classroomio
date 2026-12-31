<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import CornerDownLeftIcon from '@lucide/svelte/icons/corner-down-left';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import SearchIcon from '@lucide/svelte/icons/search';
  import SparklesIcon from '@lucide/svelte/icons/sparkles';
  import { Spinner } from '@cio/ui/base/spinner';
  import { DebouncedSearch } from '$lib/utils/functions/debounced-search.svelte';
  import { t } from '$lib/utils/functions/translations';
  import { KbSiteSearchApi } from '../../api/kb-site-search.svelte';
  import { KbAskApi } from '../../api/kb-ask.svelte';
  import { isKbAskQuestion } from '../../utils/kb-ask-utils';
  import KbSiteAskAnswer from './kb-site-ask-answer.svelte';
  import {
    getKbSiteResultContext,
    getKbSiteStarterPages,
    splitKbSearchSnippet,
    suggestKbSitePages,
    type KbSiteIndex,
    type KbSiteSpaceSection
  } from '../../utils/kb-site-utils';

  type Props = {
    open: boolean;
    siteName: string;
    index: KbSiteIndex;
    basePath: string;
    popularPageIds: string[];
    spaceSections?: KbSiteSpaceSection[];
    askAi?: boolean;
    orgName?: string;
  };

  let {
    open = $bindable(),
    siteName,
    index,
    basePath,
    popularPageIds,
    spaceSections = [],
    askAi = false,
    orgName = ''
  }: Props = $props();

  type PaletteRow = { id: string; slug: string; title: string; icon: string | null; snippet: string | null };

  const searchApi = new KbSiteSearchApi();
  const askApi = new KbAskApi();
  const debounced = new DebouncedSearch({ delayMs: 150, onApply: (value) => searchApi.search(siteName, value) });

  let activeIndex = $state(0);
  let inputElement = $state<HTMLInputElement | null>(null);
  let listElement = $state<HTMLDivElement | null>(null);

  const query = $derived(debounced.draft.trim());
  const showAsk = $derived(askAi && isKbAskQuestion(query));
  const isAnswering = $derived(askApi.question !== null && askApi.question === query);
  const askOffset = $derived(showAsk ? 1 : 0);
  const isWaiting = $derived(query.length > 0 && (searchApi.isLoading || query !== debounced.applied));
  const starter = $derived(getKbSiteStarterPages(index, popularPageIds));
  const rows = $derived.by((): PaletteRow[] => {
    if (!query) {
      return starter.pages.map((node) => ({ ...node, snippet: null }));
    }

    return searchApi.results.map((hit) => ({ ...hit, snippet: hit.snippet ?? null }));
  });
  const suggestions = $derived(
    query && !isWaiting && rows.length === 0 ? suggestKbSitePages([...index.byId.values()], searchApi.query) : []
  );
  const sectionLabel = $derived(
    query
      ? $t('kb.site.palette.pages')
      : starter.kind === 'popular'
        ? $t('kb.site.palette.popular')
        : $t('kb.site.palette.pages')
  );

  let returnFocusElement: HTMLElement | null = null;

  $effect(() => {
    if (!open) return;

    returnFocusElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    void tick().then(() => inputElement?.focus());
  });

  function close() {
    open = false;
    returnFocusElement?.focus();
    returnFocusElement = null;
    debounced.reset();
    searchApi.results = [];
    askApi.clear();
    activeIndex = 0;
  }

  function ask() {
    void askApi.askSite(siteName, query);
  }

  function handleInput(event: Event) {
    activeIndex = 0;
    debounced.input((event.currentTarget as HTMLInputElement).value);
  }

  function handleDialogKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (isAnswering) {
        askApi.clear();
        return;
      }

      close();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      inputElement?.focus();
    }
  }

  function handleKeydown(event: KeyboardEvent) {
    if (isAnswering) return;

    const count = (rows.length || suggestions.length) + askOffset;
    if (!count) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % count;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + count) % count;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (showAsk && activeIndex === 0) {
        ask();
        return;
      }

      listElement?.querySelectorAll('a')[activeIndex - askOffset]?.click();
    }
  }

  onDestroy(() => debounced.destroy());
</script>

{#snippet row(item: PaletteRow, rowIndex: number)}
  {@const section = getKbSiteResultContext(index, spaceSections, item.id)}
  <a
    href={`${basePath}/${item.slug}`}
    data-kb-link={item.slug}
    role="option"
    tabindex="-1"
    aria-selected={rowIndex + askOffset === activeIndex}
    class="flex items-start gap-2.5 rounded-md px-2.5 py-2"
    class:bg-[var(--landing-card-soft)]={rowIndex + askOffset === activeIndex}
    onmousemove={() => (activeIndex = rowIndex + askOffset)}
    onclick={close}
  >
    {#if item.icon}
      <span class="mt-px w-4 shrink-0 text-center text-sm leading-5" aria-hidden="true">{item.icon}</span>
    {:else}
      <FileTextIcon class="custom mt-0.5 size-4 shrink-0 text-[var(--landing-fg-muted)]" />
    {/if}
    <span class="min-w-0 flex-1">
      <span class="flex items-baseline gap-2">
        <span class="truncate text-sm text-[var(--landing-fg)]">{item.title}</span>
        {#if section}
          <span class="ml-auto shrink-0 truncate text-xs text-[var(--landing-fg-muted)]">{section}</span>
        {/if}
      </span>
      {#if item.snippet}
        <span class="mt-0.5 line-clamp-1 block text-xs text-[var(--landing-fg-muted)]">
          {#each splitKbSearchSnippet(item.snippet) as part, partIndex (partIndex)}
            {#if part.match}
              <mark class="rounded-sm bg-[var(--landing-panel-bg-accent)] text-[var(--landing-fg)]">{part.text}</mark>
            {:else}
              {part.text}
            {/if}
          {/each}
        </span>
      {/if}
    </span>
  </a>
{/snippet}

{#if open}
  <div class="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]">
    <button
      type="button"
      class="absolute inset-0 bg-black/30"
      aria-label={$t('kb.site.palette.close')}
      tabindex="-1"
      onclick={close}
    ></button>
    <div
      role="dialog"
      aria-modal="true"
      aria-label={$t('kb.site.search_placeholder')}
      tabindex="-1"
      onkeydown={handleDialogKeydown}
      class="relative flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[var(--landing-border)] bg-[var(--landing-card)] text-[var(--landing-fg)]"
    >
      <div class="flex items-center gap-2.5 border-b border-[var(--landing-border)] px-4">
        <SearchIcon class="custom size-4 shrink-0 text-[var(--landing-fg-muted)]" />
        <input
          bind:this={inputElement}
          value={debounced.draft}
          oninput={handleInput}
          onkeydown={handleKeydown}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="kb-site-palette-list"
          aria-autocomplete="list"
          placeholder={$t('kb.site.palette.placeholder')}
          class="h-12 min-w-0 flex-1 border-0 bg-transparent text-[15px] text-[var(--landing-fg)] outline-none placeholder:text-[var(--landing-fg-muted)] focus:ring-0"
        />
        {#if isWaiting}
          <Spinner class="size-4 text-[var(--landing-fg-muted)]" />
        {/if}
      </div>

      <div bind:this={listElement} id="kb-site-palette-list" role="listbox" class="overflow-y-auto p-1.5">
        {#if isAnswering}
          <KbSiteAskAnswer {askApi} {orgName} {basePath} onNavigate={close} />
        {:else}
          {#if showAsk}
            <button
              type="button"
              role="option"
              tabindex="-1"
              aria-selected={activeIndex === 0}
              class="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-[var(--landing-fg)]"
              class:bg-[var(--landing-card-soft)]={activeIndex === 0}
              onmousemove={() => (activeIndex = 0)}
              onclick={ask}
            >
              <SparklesIcon class="custom size-4 shrink-0 text-[var(--landing-accent)]" />
              <span class="truncate">{$t('kb.site.ask.prefix')} <b class="font-semibold">{query}</b></span>
            </button>
          {/if}
          {#if rows.length > 0}
            <p class="px-2.5 pt-1.5 pb-1 text-xs font-medium text-[var(--landing-fg-muted)]">{sectionLabel}</p>
            {#each rows as item, rowIndex (item.id)}
              {@render row(item, rowIndex)}
            {/each}
          {:else if query}
            {#if !showAsk}
              <p class="px-2.5 py-3 text-sm text-[var(--landing-fg-muted)]">
                {isWaiting ? $t('kb.site.searching') : $t('kb.site.no_results')}
              </p>
            {/if}
            {#if suggestions.length > 0}
              <p class="px-2.5 pb-1 text-xs font-medium text-[var(--landing-fg-muted)]">{$t('kb.site.did_you_mean')}</p>
              {#each suggestions as suggestion, rowIndex (suggestion.id)}
                {@render row({ ...suggestion, snippet: null }, rowIndex)}
              {/each}
            {/if}
          {:else}
            <p class="px-2.5 py-3 text-sm text-[var(--landing-fg-muted)]">{$t('kb.site.empty_title')}</p>
          {/if}
        {/if}
      </div>

      <div
        class="flex items-center gap-4 border-t border-[var(--landing-border)] px-4 py-2 text-xs text-[var(--landing-fg-muted)]"
      >
        <span class="inline-flex items-center gap-1.5">
          <kbd class="inline-flex h-5 items-center rounded border border-[var(--landing-border)] px-1">
            <CornerDownLeftIcon class="custom size-3" />
          </kbd>
          {$t('kb.site.palette.open')}
        </span>
        <span class="inline-flex items-center gap-1.5">
          <kbd class="inline-flex h-5 items-center rounded border border-[var(--landing-border)] px-1.5">esc</kbd>
          {$t('kb.site.palette.close')}
        </span>
        {#if askAi}
          <span class="ml-auto truncate">{$t('kb.site.ask.footer')}</span>
        {/if}
      </div>
    </div>
  </div>
{/if}
