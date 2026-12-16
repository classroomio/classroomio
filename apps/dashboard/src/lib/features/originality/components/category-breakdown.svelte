<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { MATCH_CATEGORIES, type CategoryBreakdown } from '../utils/report-utils';

  interface Props {
    breakdown: CategoryBreakdown;
  }

  let { breakdown }: Props = $props();

  const totalWords = $derived(MATCH_CATEGORIES.reduce((sum, category) => sum + breakdown[category], 0));

  const CATEGORY_BAR_CLASS: Record<string, string> = {
    not_cited_or_quoted: 'bg-rose-400',
    missing_quotation_marks: 'bg-amber-400',
    missing_citation: 'bg-violet-400',
    cited_and_quoted: 'bg-emerald-400'
  };
</script>

{#if totalWords === 0}
  <p class="ui:text-muted-foreground text-sm">{$t('originality.report.categories.empty')}</p>
{:else}
  <ul class="flex flex-col gap-3">
    {#each MATCH_CATEGORIES as category (category)}
      {@const words = breakdown[category]}
      {@const share = totalWords === 0 ? 0 : Math.round((words / totalWords) * 100)}
      <li class="flex flex-col gap-1">
        <div class="flex items-baseline justify-between gap-2 text-sm">
          <span class={words === 0 ? 'ui:text-muted-foreground' : ''}>
            {$t(`originality.report.categories.${category}`)}
          </span>
          <span class="ui:text-muted-foreground text-xs tabular-nums">
            {$t('originality.report.words', { count: words })}
          </span>
        </div>
        <div class="ui:bg-muted h-1.5 overflow-hidden rounded-full" aria-hidden="true">
          <div class="h-full rounded-full {CATEGORY_BAR_CLASS[category]}" style="width: {share}%"></div>
        </div>
      </li>
    {/each}
  </ul>
{/if}
