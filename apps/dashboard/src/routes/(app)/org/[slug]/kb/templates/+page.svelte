<script lang="ts">
  import { KbWorkspacePage } from '$features/kb/pages';
  import { t } from '$lib/utils/functions/translations';
</script>

<svelte:head>
  <title>{$t('kb.templates.page_title')} - ClassroomIO</title>
</svelte:head>

<KbWorkspacePage mode="templates" />
