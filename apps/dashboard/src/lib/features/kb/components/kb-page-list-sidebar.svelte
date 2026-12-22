<script lang="ts">
  import LayoutTemplateIcon from '@lucide/svelte/icons/layout-template';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import SearchIcon from '@lucide/svelte/icons/search';
  import StarIcon from '@lucide/svelte/icons/star';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { page } from '$app/state';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Spinner } from '@cio/ui/base/spinner';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';
  import { kbApi } from '../api';
  import KbPageSidebarTree from './kb-page-sidebar-tree.svelte';
  import {
    buildKbPageTree,
    partitionSidebarSections,
    readExpandedKbPageIds,
    writeExpandedKbPageIds
  } from '../utils/kb-page-tree-utils';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';

  const selectedKbPageId = $derived(page.params.kbPageId ?? null);
  let isCreating = $state(false);
  let expandedIds = $state<Set<string>>(new Set());

  const sections = $derived(partitionSidebarSections(kbApi.sidebarKbPages, $profile.id ?? ''));
  const privateTree = $derived(buildKbPageTree(sections.private));
  const workspaceTree = $derived(buildKbPageTree(sections.workspace));
  const sharedTree = $derived(buildKbPageTree(sections.shared));

  const templatesHref = $derived(resolve(`${$currentOrgPath}/kb/templates`, {}));
  const trashHref = $derived(resolve(`${$currentOrgPath}/kb/trash`, {}));

  const sectionConfig = $derived([
    {
      key: 'favorites' as const,
      title: $t('kb.sidebar.sections.favorites'),
      kbPages: sections.favorites,
      type: 'flat' as const
    },
    {
      key: 'private' as const,
      title: $t('kb.sidebar.sections.private'),
      kbPages: sections.private,
      type: 'tree' as const,
      tree: privateTree
    },
    {
      key: 'shared' as const,
      title: $t('kb.sidebar.sections.shared_with_me'),
      kbPages: sections.shared,
      type: 'tree' as const,
      tree: sharedTree
    },
    {
      key: 'organization' as const,
      title: $t('kb.sidebar.sections.organization'),
      kbPages: sections.workspace,
      type: 'tree' as const,
      tree: workspaceTree
    }
  ]);

  function kbPageHref(kbPageId: string) {
    return resolve(`${$currentOrgPath}/kb/${kbPageId}`, {});
  }

  function toggleExpanded(kbPageId: string) {
    const next = new Set(expandedIds);

    if (next.has(kbPageId)) {
      next.delete(kbPageId);
    } else {
      next.add(kbPageId);
    }

    expandedIds = next;

    if ($currentOrg.id) {
      writeExpandedKbPageIds($currentOrg.id, next);
    }
  }

  function openSearch() {
    window.dispatchEvent(new Event('kb:open-search'));
  }

  async function handleCreateKbPage() {
    isCreating = true;
    const kbPage = await kbApi.createOrganizationKbPage(t.get('kb.org.new_page_title'));
    isCreating = false;

    if (!kbPage) {
      return;
    }

    await goto(kbPageHref(kbPage.id));
  }

  $effect(() => {
    if ($currentOrg.id) {
      expandedIds = readExpandedKbPageIds($currentOrg.id);
    }
  });
</script>

<Sidebar.Root collapsible="none" class="h-full w-64 shrink-0 border-r">
  <Sidebar.Header class="gap-2">
    <h2 class="px-2 py-1 text-sm font-semibold">{$t('kb.workspace_page_title')}</h2>

    <Sidebar.Menu>
      <Sidebar.MenuItem>
        <Sidebar.MenuButton onclick={openSearch}>
          <SearchIcon />
          <span>{$t('kb.sidebar.search_placeholder')}</span>
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
      <Sidebar.MenuItem>
        <Sidebar.MenuButton onclick={handleCreateKbPage} disabled={isCreating}>
          {#if isCreating}
            <Spinner />
          {:else}
            <PlusIcon />
          {/if}
          <span>{$t('kb.sidebar.new_page')}</span>
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
    </Sidebar.Menu>
  </Sidebar.Header>

  <Sidebar.Content>
    {#if !kbApi.isSidebarLoaded}
      <div class="flex justify-center py-8">
        <Spinner />
      </div>
    {:else}
      {#each sectionConfig as section (section.key)}
        <Sidebar.Group class="px-2! py-1!">
          <Sidebar.GroupLabel>{section.title}</Sidebar.GroupLabel>
          <Sidebar.Menu>
            {#if section.kbPages.length === 0}
              <p class="ui:text-muted-foreground px-2 py-1 text-xs">{$t('kb.sidebar.section_empty')}</p>
            {:else if section.type === 'flat'}
              {#each section.kbPages as kbPage (kbPage.id)}
                <Sidebar.MenuItem>
                  <Sidebar.MenuButton isActive={selectedKbPageId === kbPage.id}>
                    {#snippet child({ props })}
                      <a href={kbPageHref(kbPage.id)} {...props}>
                        <StarIcon class="text-amber-500" />
                        <span>{displayKbPageTitle(kbPage.title)}</span>
                      </a>
                    {/snippet}
                  </Sidebar.MenuButton>
                </Sidebar.MenuItem>
              {/each}
            {:else}
              <KbPageSidebarTree
                nodes={section.tree}
                {selectedKbPageId}
                {expandedIds}
                {kbPageHref}
                onToggleExpanded={toggleExpanded}
              />
            {/if}
          </Sidebar.Menu>
        </Sidebar.Group>
      {/each}
    {/if}
  </Sidebar.Content>

  <Sidebar.Footer>
    <Sidebar.Menu>
      <Sidebar.MenuItem>
        <Sidebar.MenuButton isActive={page.url.pathname.endsWith('/kb/templates')}>
          {#snippet child({ props })}
            <a href={templatesHref} {...props}>
              <LayoutTemplateIcon />
              <span>{$t('kb.sidebar.footer.templates')}</span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
      <Sidebar.MenuItem>
        <Sidebar.MenuButton isActive={page.url.pathname.endsWith('/kb/trash')}>
          {#snippet child({ props })}
            <a href={trashHref} {...props}>
              <Trash2Icon />
              <span>{$t('kb.sidebar.footer.trash')}</span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
    </Sidebar.Menu>
  </Sidebar.Footer>
</Sidebar.Root>
