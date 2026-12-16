<script lang="ts">
  import { OriginalityReportPage } from '$features/originality';
  import { t } from '$lib/utils/functions/translations';

  let { data } = $props();
</script>

<svelte:head>
  <title>{$t('originality.report.title')} - ClassroomIO</title>
</svelte:head>

<OriginalityReportPage
  courseId={data.courseId}
  submissionId={data.submissionId}
  exerciseId={data.exerciseId}
  returnPath={data.returnPath}
/>
