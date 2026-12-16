<script lang="ts">
  import { SimilarityScoreChip } from '@cio/ui/custom/similarity-score-chip';
  import { t } from '$lib/utils/functions/translations';
  import { toCheckStatus } from '../utils/report-utils';

  interface Props {
    status: string;
    percent?: number | null;
    flagCount?: number;
    size?: 'sm' | 'default';
    class?: string;
    testId?: string;
  }

  let { status, percent = null, flagCount = 0, size = 'default', class: className, testId }: Props = $props();

  const labels = $derived({
    similarity: $t('originality.chip.similarity'),
    pending: $t('originality.chip.pending'),
    failed: $t('originality.chip.failed'),
    skipped: $t('originality.chip.skipped'),
    flags: $t('originality.chip.flags')
  });
</script>

<SimilarityScoreChip status={toCheckStatus(status)} {percent} {flagCount} {size} {labels} class={className} {testId} />
