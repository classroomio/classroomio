<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props, variant }: SiteBlockProps<'live-stats'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const metricLabel = {
    learners: 'statLearners',
    courses: 'statCourses',
    certificates: 'statCertificates',
    rating: 'statRating'
  } as const;

  const stats = $derived(ctx.dataFor(id).stats ?? {});
  const entries = $derived(
    (props.metrics ?? [])
      .filter((metric) => stats[metric] !== undefined)
      .map((metric) => ({
        metric,
        value:
          metric === 'rating'
            ? (stats[metric] as number).toFixed(1)
            : new Intl.NumberFormat('en-US').format(stats[metric] as number),
        label: ctx.label(metricLabel[metric])
      }))
  );
</script>

{#if entries.length > 0}
  <dl class={cn('ui:m-0 ui:grid ui:gap-6 ui:grid-cols-2', entries.length > 2 && 'ui:@[900px]:grid-cols-4')}>
    {#each entries as entry (entry.metric)}
      <div class={cn(variant === 'cards' && t.card)}>
        <dt class={t.statValue}>{entry.value}</dt>
        <dd class={cn(t.statLabel, 'ui:m-0')}>{entry.label}</dd>
      </div>
    {/each}
  </dl>
{:else}
  <BlockEmpty message={ctx.label('emptyStats')} />
{/if}
