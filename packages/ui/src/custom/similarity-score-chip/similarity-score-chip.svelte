<script lang="ts">
  import FlagIcon from '@lucide/svelte/icons/flag';
  import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
  import CircleDashedIcon from '@lucide/svelte/icons/circle-dashed';
  import { cn } from '../../tools';
  import {
    SIMILARITY_BAND_CLASSES,
    formatSimilarityPercent,
    getSimilarityBand,
    type SimilarityCheckStatus
  } from './similarity-band';
  import type { SimilarityScoreChipLabels } from './types';

  const RING_RADIUS = 6;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

  interface Props {
    status: SimilarityCheckStatus;
    /** Similarity percentage, 0 to 100. Read only when `status` is `completed`. */
    percent?: number | null;
    flagCount?: number;
    size?: 'sm' | 'default';
    labels: SimilarityScoreChipLabels;
    class?: string;
    testId?: string;
  }

  let { status, percent = null, flagCount = 0, size = 'default', labels, class: className, testId }: Props = $props();

  const isScored = $derived(status === 'completed' && percent !== null);
  const isPending = $derived(status === 'queued' || status === 'processing');
  const band = $derived(isScored ? getSimilarityBand(percent ?? 0) : 'none');
  const bandClasses = $derived(SIMILARITY_BAND_CLASSES[band]);
  const percentLabel = $derived(isScored ? formatSimilarityPercent(percent ?? 0) : '');
  const ringOffset = $derived(RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(100, percent ?? 0)) / 100));
  const accessibleLabel = $derived.by(() => {
    if (isScored) return `${labels.similarity} ${percentLabel}`;
    if (isPending) return labels.pending;
    if (status === 'failed') return labels.failed;

    return labels.skipped;
  });
</script>

<span
  class={cn(
    'ui:inline-flex ui:items-center ui:gap-1.5 ui:rounded-full ui:border ui:font-medium ui:tabular-nums ui:whitespace-nowrap',
    size === 'sm' ? 'ui:h-6 ui:px-2 ui:text-xs' : 'ui:h-7 ui:px-2.5 ui:text-sm',
    bandClasses.chip,
    className
  )}
  title={accessibleLabel}
  aria-label={flagCount > 0 ? `${accessibleLabel}, ${labels.flags} ${flagCount}` : accessibleLabel}
  role="status"
  data-testid={testId}
  data-band={band}
>
  {#if isScored}
    <svg class="ui:size-3.5 ui:shrink-0 ui:-rotate-90" viewBox="0 0 16 16" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r={RING_RADIUS}
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        class={bandClasses.track}
      />
      <circle
        cx="8"
        cy="8"
        r={RING_RADIUS}
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        class={bandClasses.ring}
        stroke-dasharray={RING_CIRCUMFERENCE}
        stroke-dashoffset={ringOffset}
      />
    </svg>
    <span aria-hidden="true">{percentLabel}</span>
  {:else if isPending}
    <CircleDashedIcon class="ui:size-3.5 ui:shrink-0 ui:animate-spin ui:[animation-duration:3s]" aria-hidden="true" />
    <span aria-hidden="true">{labels.pending}</span>
  {:else if status === 'failed'}
    <CircleAlertIcon class="ui:size-3.5 ui:shrink-0" aria-hidden="true" />
    <span aria-hidden="true">{labels.failed}</span>
  {:else}
    <span aria-hidden="true">{labels.skipped}</span>
  {/if}

  {#if flagCount > 0}
    <span class="ui:flex ui:items-center ui:gap-0.5 ui:border-l ui:border-current/20 ui:pl-1.5" aria-hidden="true">
      <FlagIcon class="ui:size-3 ui:shrink-0" />
      {flagCount}
    </span>
  {/if}
</span>
