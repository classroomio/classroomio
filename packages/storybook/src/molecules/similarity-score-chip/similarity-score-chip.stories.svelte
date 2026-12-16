<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { SimilarityScoreChip } from '@cio/ui/custom/similarity-score-chip';

  import { FIELDS } from './fields';

  const LABELS = {
    similarity: 'Similarity',
    pending: 'Checking',
    failed: 'Check failed',
    skipped: 'Not checked',
    flags: 'Flags'
  };

  const { Story } = defineMeta({
    title: 'Molecules/SimilarityScoreChip',
    component: SimilarityScoreChip,
    parameters: {
      layout: 'centered',
      controls: {
        include: FIELDS
      }
    },
    args: { status: 'completed', percent: 34, flagCount: 0, size: 'default', labels: LABELS },
    tags: ['autodocs']
  });
</script>

<Story name="Default" />

<Story name="Bands">
  {#snippet template()}
    <div class="flex flex-wrap items-center gap-3">
      <SimilarityScoreChip status="completed" percent={0} labels={LABELS} />
      <SimilarityScoreChip status="completed" percent={8.4} labels={LABELS} />
      <SimilarityScoreChip status="completed" percent={34} labels={LABELS} />
      <SimilarityScoreChip status="completed" percent={99.5} labels={LABELS} />
    </div>
  {/snippet}
</Story>

<Story name="States">
  {#snippet template()}
    <div class="flex flex-wrap items-center gap-3">
      <SimilarityScoreChip status="queued" labels={LABELS} />
      <SimilarityScoreChip status="failed" labels={LABELS} />
      <SimilarityScoreChip status="skipped" labels={LABELS} />
      <SimilarityScoreChip status="completed" percent={62} flagCount={3} labels={LABELS} />
      <SimilarityScoreChip status="completed" percent={12} size="sm" labels={LABELS} />
    </div>
  {/snippet}
</Story>
