<script lang="ts">
  import { Badge } from '@cio/ui/base/badge';
  import * as Page from '@cio/ui/base/page';
  import * as Tabs from '@cio/ui/base/tabs';
  import { orgApi } from '$features/org/api/org.svelte';
  import { t } from '$lib/utils/functions/translations';
  import { page } from '$app/state';
  import { currentOrg } from '$lib/utils/store/org';
  import { siteApi } from '$features/site/api/site.svelte';
  import PagesManager from '$features/site/components/manage/pages-manager.svelte';
  import RedirectsManager from '$features/site/components/manage/redirects-manager.svelte';
  import { RedirectsDraft } from '$features/site/components/manage/redirects-draft.svelte';

  const redirectsDraft = new RedirectsDraft();

  let activeTab = $state('pages');
  let loadedOrgId = '';

  const pageCount = $derived(siteApi.overview?.pages.length);

  $effect(() => {
    const organizationId = $currentOrg.id;

    if (!organizationId || $currentOrg.siteName !== page.params.slug || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    void siteApi.load();
    void redirectsDraft.load();
    void orgApi.getOrgTeam();
  });
</script>

<Page.Body>
  {#snippet child()}
    <Tabs.Root bind:value={activeTab}>
      <Tabs.List>
        <Tabs.Trigger value="pages">
          {$t('site.manage.tabs.pages')}
          {#if pageCount !== undefined}
            <Badge variant="secondary">{pageCount}</Badge>
          {/if}
        </Tabs.Trigger>
        <Tabs.Trigger value="redirects">
          {$t('site.manage.tabs.redirects')}
          {#if redirectsDraft.isLoaded}
            <Badge variant="secondary">{redirectsDraft.savedRows.length}</Badge>
          {/if}
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="pages" class="pt-4">
        <PagesManager />
      </Tabs.Content>
      <Tabs.Content value="redirects" class="pt-4">
        <RedirectsManager draft={redirectsDraft} />
      </Tabs.Content>
    </Tabs.Root>
  {/snippet}
</Page.Body>

<Page.SettingsActions
  hasChanges={redirectsDraft.hasChanges}
  loading={redirectsDraft.isSaving}
  statusLabel={$t('common.unsaved_changes.label')}
  discardLabel={$t('common.discard')}
  saveLabel={$t('common.save_changes')}
  onSave={() => redirectsDraft.save()}
  onDiscard={() => redirectsDraft.discard()}
/>
