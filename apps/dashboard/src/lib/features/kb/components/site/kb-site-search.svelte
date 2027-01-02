<script lang="ts">
  import { onDestroy } from 'svelte';
  import * as InputGroup from '@cio/ui/base/input-group';
  import { Spinner } from '@cio/ui/base/spinner';
  import SearchIcon from '@lucide/svelte/icons/search';
  import SparklesIcon from '@lucide/svelte/icons/sparkles';
  import { DebouncedSearch } from '$lib/utils/functions/debounced-search.svelte';
  import { t } from '$lib/utils/functions/translations';
  import { KbSiteSearchApi } from '../../api/kb-site-search.svelte';
  import { KbAskApi } from '../../api/kb-ask.svelte';
  import { isKbAskQuestion } from '../../utils/kb-ask-utils';
  import KbSiteAskAnswer from './kb-site-ask-answer.svelte';
  import {
    getKbSiteResultContext,
    splitKbSearchSnippet,
    suggestKbSitePages,
    type KbSiteIndex,
    type KbSiteSpaceSection
  } from '../../utils/kb-site-utils';

  type Props = {
    siteName: string;
    index: KbSiteIndex;
    pageCount: number;
    basePath: string;
    spaceSections?: KbSiteSpaceSection[];
    variant?: 'hero' | 'compact';
    askAi?: boolean;
    orgName?: string;
  };

  let {
    siteName,
    index,
    pageCount,
    basePath,
    spaceSections = [],
    variant = 'compact',
    askAi = false,
    orgName = ''
  }: Props = $props();

  const searchApi = new KbSiteSearchApi();
  const askApi = new KbAskApi();
  const debounced = new DebouncedSearch({ delayMs: 200, onApply: (value) => searchApi.search(siteName, value) });

  let focused = $state(false);
  let activeIndex = $state(0);
  let resultsElement = $state<HTMLDivElement>();
  let inputElement = $state<HTMLInputElement | null>(null);

  const trimmedDraft = $derived(debounced.draft.trim());
  const hasQuery = $derived(trimmedDraft.length > 0);
  const showAsk = $derived(askAi && isKbAskQuestion(trimmedDraft));
  const isAnswering = $derived(askApi.question !== null && askApi.question === trimmedDraft);
  const askOffset = $derived(showAsk ? 1 : 0);
  const showResults = $derived(focused && hasQuery);
  const isWaiting = $derived(searchApi.isLoading || debounced.draft.trim() !== debounced.applied);
  const suggestions = $derived(
    !isWaiting && searchApi.results.length === 0 ? suggestKbSitePages([...index.byId.values()], searchApi.query) : []
  );
  const placeholder = $derived(
    variant === 'hero' ? $t('kb.site.search_count', { count: pageCount }) : $t('kb.site.search_placeholder')
  );

  function ask() {
    void askApi.askSite(siteName, trimmedDraft);
  }

  function handleInput(event: Event) {
    activeIndex = 0;
    debounced.input((event.currentTarget as HTMLInputElement).value);
  }

  /** Fills the box with a term and searches straight away, used by the popular search chips. */
  export function searchFor(term: string) {
    activeIndex = 0;
    debounced.input(term);
    debounced.flush();
    inputElement?.focus();
  }

  function handleKeydown(event: KeyboardEvent) {
    const count = searchApi.results.length + askOffset;

    if (event.key === 'Escape') {
      if (isAnswering) {
        askApi.clear();
        return;
      }

      focused = false;
      return;
    }

    if (isAnswering) return;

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

      resultsElement?.querySelectorAll('a')[activeIndex - askOffset]?.click();
    }
  }

  function handleResultClick() {
    debounced.reset();
    searchApi.results = [];
    askApi.clear();
    focused = false;
  }

  function handleFocusOut(event: FocusEvent) {
    const container = event.currentTarget as HTMLElement;
    if (event.relatedTarget instanceof Node && container.contains(event.relatedTarget)) return;

    focused = false;
  }

  onDestroy(() => debounced.destroy());
</script>

<div
  class="relative w-full"
  class:max-w-xl={variant === 'hero'}
  onfocusin={() => (focused = true)}
  onfocusout={handleFocusOut}
>
  <InputGroup.Root
    class={variant === 'hero'
      ? 'h-12! rounded-[var(--landing-radius-pill)]! border-[color-mix(in_oklab,var(--landing-fg)_12%,transparent)]! bg-[var(--landing-card)]! shadow-none! @3xl:h-13!'
      : 'h-9! border-[var(--landing-border)]! bg-[var(--landing-card)]!'}
  >
    <InputGroup.Input
      bind:ref={inputElement}
      value={debounced.draft}
      oninput={handleInput}
      onkeydown={handleKeydown}
      type="search"
      role="combobox"
      aria-expanded={showResults}
      aria-autocomplete="list"
      {placeholder}
      aria-label={$t('kb.site.search_placeholder')}
      class={variant === 'hero' ? 'text-base! text-[var(--landing-fg)]!' : 'text-sm! text-[var(--landing-fg)]!'}
    />
    <InputGroup.Addon>
      <SearchIcon class="custom text-[var(--landing-fg-muted)]" />
    </InputGroup.Addon>
    {#if hasQuery && isWaiting}
      <InputGroup.Addon align="inline-end">
        <Spinner class="size-4 text-[var(--landing-fg-muted)]" />
      </InputGroup.Addon>
    {/if}
  </InputGroup.Root>

  {#if showResults}
    <div
      bind:this={resultsElement}
      role="listbox"
      class="absolute top-full right-0 left-0 z-40 mt-2 max-h-[min(28rem,70vh)] overflow-y-auto rounded-lg border border-[var(--landing-border)] bg-[var(--landing-card)] py-1 text-left"
    >
      {#if isAnswering}
        <KbSiteAskAnswer {askApi} {orgName} {basePath} onNavigate={handleResultClick} />
      {:else}
        {#if showAsk}
          <button
            type="button"
            role="option"
            aria-selected={activeIndex === 0}
            class="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-[var(--landing-fg)]"
            class:bg-[var(--landing-card-soft)]={activeIndex === 0}
            onmousemove={() => (activeIndex = 0)}
            onclick={ask}
          >
            <SparklesIcon class="custom size-4 shrink-0 text-[var(--landing-accent)]" />
            <span class="truncate">{$t('kb.site.ask.prefix')} <b class="font-semibold">{trimmedDraft}</b></span>
          </button>
        {/if}
        {#each searchApi.results as result, resultIndex (result.id)}
          {@const collection = getKbSiteResultContext(index, spaceSections, result.id)}
          <a
            href={`${basePath}/${result.slug}`}
            data-kb-link={result.slug}
            role="option"
            aria-selected={resultIndex + askOffset === activeIndex}
            class="flex gap-3 px-4 py-2.5"
            class:bg-[var(--landing-card-soft)]={resultIndex + askOffset === activeIndex}
            onmousemove={() => (activeIndex = resultIndex + askOffset)}
            onclick={handleResultClick}
          >
            <span class="mt-0.5 text-base leading-none" aria-hidden="true">{result.icon ?? '📄'}</span>
            <span class="min-w-0 flex-1">
              <span class="flex items-baseline gap-2">
                <span class="truncate text-sm font-medium text-[var(--landing-fg)]">{result.title}</span>
                {#if collection}
                  <span class="shrink-0 truncate text-xs text-[var(--landing-fg-muted)]">{collection}</span>
                {/if}
              </span>
              {#if result.snippet}
                <span class="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-[var(--landing-fg-muted)]">
                  {#each splitKbSearchSnippet(result.snippet) as part, partIndex (partIndex)}
                    {#if part.match}
                      <mark class="rounded-sm bg-[var(--landing-panel-bg-accent)] font-medium text-[var(--landing-fg)]"
                        >{part.text}</mark
                      >
                    {:else}
                      {part.text}
                    {/if}
                  {/each}
                </span>
              {/if}
            </span>
          </a>
        {:else}
          {#if !showAsk}
            <p class="px-4 py-3 text-sm text-[var(--landing-fg-muted)]">
              {isWaiting ? $t('kb.site.searching') : $t('kb.site.no_results')}
            </p>
          {/if}
          {#if suggestions.length > 0}
            <p class="px-4 pb-1 text-xs font-medium text-[var(--landing-fg-muted)]">{$t('kb.site.did_you_mean')}</p>
            {#each suggestions as suggestion (suggestion.id)}
              <a
                href={`${basePath}/${suggestion.slug}`}
                data-kb-link={suggestion.slug}
                class="flex items-center gap-3 px-4 py-2 text-sm text-[var(--landing-fg)] hover:bg-[var(--landing-card-soft)]"
                onclick={handleResultClick}
              >
                <span aria-hidden="true">{suggestion.icon ?? '📄'}</span>
                <span class="truncate">{suggestion.title}</span>
              </a>
            {/each}
          {/if}
        {/each}
      {/if}
      {#if showAsk || isAnswering}
        <p class="mt-1 border-t border-[var(--landing-border)] px-4 pt-2 pb-1 text-xs text-[var(--landing-fg-muted)]">
          {$t('kb.site.ask.footer')}
        </p>
      {/if}
    </div>
  {/if}
</div>
