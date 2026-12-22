<script lang="ts">
  import { page } from '$app/state';
  import { KbSourceSettingsPage } from '$features/kb/pages';
  import { t } from '$lib/utils/functions/translations';
</script>

<svelte:head>
  <title>{$t('kb.sources.title')} - ClassroomIO</title>
</svelte:head>

{#key page.params.sourceId}
  <KbSourceSettingsPage sourceId={page.params.sourceId!} />
{/key}
