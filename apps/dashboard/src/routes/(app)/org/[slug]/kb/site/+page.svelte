<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { KbSiteSettingsPage } from '$features/kb/pages';
  import { currentOrg, currentOrgPath, isOrgAdmin } from '$lib/utils/store/org';

  $effect(() => {
    if (!$currentOrg.roleId || $isOrgAdmin) return;

    goto(resolve(`${$currentOrgPath}/kb`, {}));
  });
</script>

{#if $isOrgAdmin}
  <KbSiteSettingsPage />
{/if}
