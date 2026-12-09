<script lang="ts">
  import { goto } from '$app/navigation';
  import { MergeWizard } from '$features/course-merge/components';
  import { isOrgAdmin, currentOrgPath } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';

  $effect(() => {
    if ($isOrgAdmin !== false) return;

    goto(`${$currentOrgPath}/courses`, { replaceState: true });
  });
</script>

<svelte:head>
  <title>{$t('course.merge.title')} - ClassroomIO</title>
</svelte:head>

{#if $isOrgAdmin}
  <MergeWizard />
{/if}
