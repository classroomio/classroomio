<script lang="ts">
  import * as Page from '@cio/ui/base/page';
  import { currentOrg } from '$lib/utils/store/org';
  import { siteApi } from '$features/site/api/site.svelte';
  import TemplatesManager from '$features/site/components/manage/templates-manager.svelte';

  let loadedOrgId = '';

  $effect(() => {
    const organizationId = $currentOrg.id;

    if (!organizationId || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;

    if (!siteApi.overview) void siteApi.load();
  });
</script>

<Page.Body>
  {#snippet child()}
    <TemplatesManager />
  {/snippet}
</Page.Body>
