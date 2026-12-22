<script lang="ts">
  import { onDestroy } from 'svelte';
  import * as InputGroup from '@cio/ui/base/input-group';
  import { Spinner } from '@cio/ui/base/spinner';
  import SearchIcon from '@lucide/svelte/icons/search';
  import { DebouncedSearch } from '$lib/utils/functions/debounced-search.svelte';
  import { t } from '$lib/utils/functions/translations';
  import { KbSiteSearchApi } from '../../api/kb-site-search.svelte';
  import { getKbSitePath, splitKbSearchSnippet, suggestKbSitePages, type KbSiteIndex } from '../../utils/kb-site-utils';

  type Props = {
    siteName: string;
    index: KbSiteIndex;
    pageCount: number;
    basePath: string;
    variant?: 'hero' | 'compact';
  };

  let { siteName, index, pageCount, basePath, variant = 'compact' }: Props = $props();

  const searchApi = new KbSiteSearchApi();
  const debounced = new DebouncedSearch({ delayMs: 200, onApply: (value) => searchApi.search(siteName, value) });

  let focused = $state(false);
  let activeIndex = $state(0);
  let resultsElement = $state<HTMLDivElement>();
  let inputElement = $state<HTMLInputElement | null>(null);

  const hasQuery = $derived(debounced.draft.trim().length > 0);
  const showResults = $derived(focused && hasQuery);
  const isWaiting = $derived(searchApi.isLoading || debounced.draft.trim() !== debounced.applied);
  const suggestions = $derived(
    !isWaiting && searchApi.results.length === 0 ? suggestKbSitePages([...index.byId.values()], searchApi.query) : []
  );
  const placeholder = $derived(
    variant === 'hero' ? $t('kb.site.search_count', { count: pageCount }) : $t('kb.site.search_placeholder')
  );

  function collectionTitle(kbPageId: string) {
    const path = getKbSitePath(index, kbPageId);

    return path.length > 1 ? path[0].title : null;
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
    const count = searchApi.results.length;

    if (event.key === 'Escape') {
      focused = false;
      return;
    }

    if (!count) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % count;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + count) % count;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      resultsElement?.querySelectorAll('a')[activeIndex]?.click();
    }
  }

  function handleResultClick() {
    debounced.reset();
    searchApi.results = [];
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
      ? 'h-12! rounded-[var(--landing-radius-pill)]! border-[var(--landing-border)]! bg-[var(--landing-card)]! shadow-sm!'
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
      class="absolute top-full right-0 left-0 z-40 mt-2 max-h-[min(28rem,70vh)] overflow-y-auto rounded-lg border border-[var(--landing-border)] bg-[var(--landing-card)] py-1 text-left shadow-lg"
    >
      {#each searchApi.results as result, resultIndex (result.id)}
        {@const collection = collectionTitle(result.id)}
        <a
          href={`${basePath}/${result.slug}`}
          data-kb-link={result.slug}
          role="option"
          aria-selected={resultIndex === activeIndex}
          class="flex gap-3 px-4 py-2.5"
          class:bg-[var(--landing-card-soft)]={resultIndex === activeIndex}
          onmouseenter={() => (activeIndex = resultIndex)}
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
        <p class="px-4 py-3 text-sm text-[var(--landing-fg-muted)]">
          {isWaiting ? $t('kb.site.searching') : $t('kb.site.no_results')}
        </p>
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
    </div>
  {/if}
</div>
