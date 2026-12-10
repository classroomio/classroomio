<script lang="ts">
  import { page } from '$app/state';
  import { KbWorkspacePage } from '$features/kb/pages';
  import { t } from '$lib/utils/functions/translations';

  const kbPageId = $derived(page.params.kbPageId as string);
</script>

<svelte:head>
  <title>{$t('kb.editor.page_title')} - ClassroomIO</title>
</svelte:head>

<KbWorkspacePage {kbPageId} />
