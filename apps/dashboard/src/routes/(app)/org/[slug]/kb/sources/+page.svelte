<script lang="ts">
  import { KbSourcesPage } from '$features/kb/pages';
  import { t } from '$lib/utils/functions/translations';
</script>

<svelte:head>
  <title>{$t('kb.sources.title')} - ClassroomIO</title>
</svelte:head>

<KbSourcesPage />
