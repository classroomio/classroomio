<script lang="ts">
  import EyeIcon from '@lucide/svelte/icons/eye';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import LockIcon from '@lucide/svelte/icons/lock';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import { cn } from '../../tools';
  import { formatSimilarityPercent } from '../similarity-score-chip/similarity-band';
  import { getHighlightTone } from '../match-highlighter/tones';
  import { sortSourcesByShare } from './sort-sources';
  import type { SourceListItem, SourceListLabels } from './types';

  interface Props {
    sources: SourceListItem[];
    activeKey?: string | null;
    labels: SourceListLabels;
    onSelect?: (source: SourceListItem) => void;
    onToggleExclude?: (source: SourceListItem) => void;
    class?: string;
    testId?: string;
  }

  let { sources, activeKey = null, labels, onSelect, onToggleExclude, class: className, testId }: Props = $props();

  const sortedSources = $derived(sortSourcesByShare(sources));

  function getExternalHref(href: string | null | undefined): string | null {
    if (!href) return null;

    try {
      const url = new URL(href);

      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
    } catch {
      return null;
    }
  }
</script>

{#if sortedSources.length === 0}
  <p class={cn('ui:text-muted-foreground ui:px-1 ui:py-6 ui:text-center ui:text-sm', className)} data-testid={testId}>
    {labels.empty}
  </p>
{:else}
  <ol class={cn('ui:flex ui:flex-col ui:gap-1.5', className)} data-testid={testId}>
    {#each sortedSources as source, index (source.key)}
      {@const tone = getHighlightTone(source.tone)}
      {@const isActive = source.key === activeKey}
      {@const externalHref = getExternalHref(source.href)}
      <li
        class={cn(
          'ui:group ui:relative ui:flex ui:items-stretch ui:rounded-lg ui:border ui:transition-colors',
          isActive ? 'ui:border-primary/50 ui:bg-primary/5' : 'ui:border-border ui:bg-card ui:hover:bg-muted/50',
          source.excluded && 'ui:opacity-60'
        )}
      >
        <button
          type="button"
          class="ui:flex ui:min-w-0 ui:flex-1 ui:items-start ui:gap-3 ui:rounded-lg ui:p-3 ui:text-left ui:focus-visible:ring-ring ui:focus-visible:ring-2 ui:focus-visible:outline-none"
          aria-pressed={isActive}
          onclick={() => onSelect?.(source)}
          data-source-key={source.key}
        >
          <span
            class={cn(
              'ui:mt-0.5 ui:flex ui:size-6 ui:shrink-0 ui:items-center ui:justify-center ui:rounded-md ui:text-xs ui:font-semibold ui:text-white',
              tone.swatch
            )}
            aria-hidden="true"
          >
            {index + 1}
          </span>
          <span class="ui:flex ui:min-w-0 ui:flex-1 ui:flex-col ui:gap-1">
            <span class="ui:flex ui:items-center ui:gap-1.5">
              {#if source.locked}
                <LockIcon class="ui:text-muted-foreground ui:size-3.5 ui:shrink-0" aria-label={labels.locked} />
              {/if}
              <span class="ui:line-clamp-2 ui:text-sm ui:font-medium ui:break-words">{source.title}</span>
            </span>
            {#if source.subtitle}
              <span class="ui:text-muted-foreground ui:truncate ui:text-xs">{source.subtitle}</span>
            {/if}
            <span
              class="ui:text-muted-foreground ui:flex ui:flex-wrap ui:items-center ui:gap-x-2 ui:gap-y-1 ui:text-xs"
            >
              {#if source.matchType}
                <span class="ui:bg-muted ui:text-foreground/80 ui:rounded ui:px-1.5 ui:py-px">
                  {labels.matchTypes[source.matchType]}
                </span>
              {/if}
              {#if source.note}
                <span
                  class="ui:rounded ui:bg-indigo-50 ui:px-1.5 ui:py-px ui:text-indigo-800 ui:dark:bg-indigo-950 ui:dark:text-indigo-200"
                >
                  {source.note}
                </span>
              {/if}
              <span>{labels.words(source.matchedWords)}</span>
              {#if source.excluded}
                <span class="ui:font-medium">{labels.excluded}</span>
              {/if}
            </span>
          </span>
          <span class="ui:shrink-0 ui:text-base ui:font-semibold ui:tabular-nums">
            {formatSimilarityPercent(source.percent)}
          </span>
        </button>
        {#if externalHref}
          <a
            href={externalHref}
            target="_blank"
            rel="noopener noreferrer"
            class="ui:text-muted-foreground ui:hover:text-foreground ui:focus-visible:ring-ring ui:flex ui:w-9 ui:shrink-0 ui:items-center ui:justify-center ui:border-l ui:focus-visible:ring-2 ui:focus-visible:outline-none"
            title={labels.openLink}
            aria-label={labels.openLink}
          >
            <ExternalLinkIcon class="ui:size-4" />
          </a>
        {/if}
        {#if onToggleExclude}
          <button
            type="button"
            class="ui:text-muted-foreground ui:hover:text-foreground ui:focus-visible:ring-ring ui:flex ui:w-9 ui:shrink-0 ui:items-center ui:justify-center ui:rounded-r-lg ui:border-l ui:focus-visible:ring-2 ui:focus-visible:outline-none"
            title={source.excluded ? labels.include : labels.exclude}
            aria-label={source.excluded ? labels.include : labels.exclude}
            aria-pressed={source.excluded}
            onclick={() => onToggleExclude(source)}
          >
            {#if source.excluded}
              <EyeOffIcon class="ui:size-4" />
            {:else}
              <EyeIcon class="ui:size-4" />
            {/if}
          </button>
        {/if}
      </li>
    {/each}
  </ol>
{/if}
