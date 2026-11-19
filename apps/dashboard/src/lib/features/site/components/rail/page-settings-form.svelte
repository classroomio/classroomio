<script lang="ts">
  import PageSettingsFields from './page-settings-fields.svelte';

  interface Props {
    pageId: string;
  }

  let { pageId }: Props = $props();
</script>

{#key pageId}
  <PageSettingsFields {pageId} />
{/key}
