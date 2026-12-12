<script lang="ts">
  import * as Page from '@cio/ui/base/page';
  import { page } from '$app/state';
  import { orgApi } from '$features/org/api/org.svelte';
  import { siteApi } from '$features/site/api/site.svelte';
  import PostsManager from '$features/site/components/posts/posts-manager.svelte';
  import { currentOrg } from '$lib/utils/store/org';

  let loadedOrgId = '';

  $effect(() => {
    const organizationId = $currentOrg.id;

    if (!organizationId || $currentOrg.siteName !== page.params.slug || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    void siteApi.load();
    void orgApi.getOrgTeam();
  });
</script>

<Page.Body>
  {#snippet child()}
    <PostsManager />
  {/snippet}
</Page.Body>
