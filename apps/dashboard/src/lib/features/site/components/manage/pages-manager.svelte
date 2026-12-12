<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import LockIcon from '@lucide/svelte/icons/lock';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { Badge, type BadgeVariant } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Switch } from '@cio/ui/base/switch';
  import * as Table from '@cio/ui/base/table';
  import { Empty } from '@cio/ui/custom/empty';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { Search } from '@cio/ui/custom/search';
  import { orgApi } from '$features/org/api/org.svelte';
  import SortSelect from '$features/ui/sort-select.svelte';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath } from '$lib/utils/store/org';
  import { siteApi } from '../../api/site.svelte';
  import { sitePageApi } from '../../api/site-page.svelte';
  import type { SitePageSummary } from '../../utils/types';
  import AddPageDialog from './add-page-dialog.svelte';
  import PageSettingsDialog from './page-settings-dialog.svelte';
  import {
    filterPages,
    findMemberLabel,
    formatFullDate,
    formatPagePath,
    formatRelativeTime,
    getPageStatusKey,
    suggestDuplicateSlug,
    type PageStatusFilter
  } from './manage-utils';

  const STATUS_BADGE_VARIANTS: Record<ReturnType<typeof getPageStatusKey>, BadgeVariant> = {
    published: 'success',
    changed: 'warning',
    draft: 'secondary'
  };

  let search = $state('');
  let statusFilter = $state<PageStatusFilter>('all');
  let isAddOpen = $state(false);
  let settingsPage = $state<SitePageSummary | null>(null);
  let pageToDelete = $state<SitePageSummary | null>(null);
  let togglingPageId = $state<string | null>(null);
  let isDeleting = $state(false);
  let isDuplicating = $state(false);

  const overview = $derived(siteApi.overview);
  const pages = $derived(overview?.pages ?? []);
  const isPaid = $derived(overview?.plan.isPaid ?? false);
  const maxPages = $derived(overview?.plan.maxPages ?? 1);
  const isAtPageLimit = $derived(pages.length >= maxPages);
  const canAddPages = $derived(isPaid && !isAtPageLimit);
  const takenSlugs = $derived(pages.map((page) => page.slug));
  const visiblePages = $derived(filterPages(pages, search, statusFilter));

  const statusOptions = $derived([
    { value: 'all', label: $t('site.manage.status.all') },
    { value: 'published', label: $t('site.manage.status.published') },
    { value: 'changed', label: $t('site.manage.status.changed') },
    { value: 'draft', label: $t('site.manage.status.draft') }
  ]);

  function editorHref(pageId: string) {
    return resolve(`${$currentOrgPath}/site/edit?page=${pageId}`, {});
  }

  function openEditor(pageId: string) {
    return goto(editorHref(pageId));
  }

  async function toggleShowInNav(page: SitePageSummary, showInNav: boolean) {
    togglingPageId = page.id;

    const result = await sitePageApi.updateSettings(page.id, { showInNav });

    if (result) {
      await siteApi.load();
      snackbar.success('site.snackbar.page_updated');
    }

    togglingPageId = null;
  }

  async function duplicatePage(page: SitePageSummary) {
    if (isDuplicating) return;

    isDuplicating = true;

    const result = await sitePageApi.createPage({
      title: t.get('site.manage.copy_title', { title: page.title }),
      slug: suggestDuplicateSlug(page.slug, takenSlugs),
      seo: page.seo,
      showInNav: false,
      access: page.access,
      source: { kind: 'duplicate', pageId: page.id }
    });

    isDuplicating = false;

    if (result) await siteApi.load();
  }

  async function confirmDelete() {
    if (!pageToDelete) return;

    isDeleting = true;

    const result = await sitePageApi.deletePage(pageToDelete.id);

    isDeleting = false;

    if (!result) return;

    pageToDelete = null;
    await siteApi.load();
  }

  function handleSettingsSaved() {
    settingsPage = null;
    snackbar.success('site.snackbar.page_updated');
    void siteApi.load();
  }

  function handleDeleteOpenChange(isOpen: boolean) {
    if (!isOpen && !isDeleting) pageToDelete = null;
  }
</script>

<div class="flex flex-col gap-4">
  {#if overview && !isPaid}
    <div
      class="ui:border-border ui:bg-muted/40 flex flex-col gap-1 rounded-lg border p-4 text-sm"
      data-testid="site-pages-plan-notice"
    >
      <p class="font-medium">{$t('site.manage.plan_notice.title')}</p>
      <p class="ui:text-muted-foreground">{$t('site.manage.plan_notice.description')}</p>
    </div>
  {:else if overview && isAtPageLimit}
    <div class="ui:border-border ui:bg-muted/40 rounded-lg border p-4 text-sm">
      <p class="ui:text-muted-foreground">{$t('site.manage.page_limit', { count: maxPages })}</p>
    </div>
  {/if}

  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <Search class="w-64 max-w-full" placeholder={$t('site.manage.search_placeholder')} bind:value={search} />
      <SortSelect
        options={statusOptions}
        value={statusFilter}
        onValueChange={(value) => (statusFilter = value as PageStatusFilter)}
      />
    </div>
    <Button size="sm" onclick={() => (isAddOpen = true)} disabled={!canAddPages} data-testid="site-add-page">
      <PlusIcon class="size-4" />
      {$t('site.manage.add_page.cta')}
    </Button>
  </div>

  {#if !overview && siteApi.error && !siteApi.isLoading}
    <Empty title={$t('site.manage.load_failed')} description={siteApi.error} variant="page">
      <Button size="sm" onclick={() => siteApi.load()}>{$t('site.manage.actions.retry')}</Button>
    </Empty>
  {:else if overview && pages.length === 0}
    <Empty
      title={$t('site.manage.empty.title')}
      description={$t('site.manage.empty.description')}
      icon={FileTextIcon}
      variant="page"
    />
  {:else}
    <div class="ui:border-border overflow-x-auto rounded-lg border">
      <Table.Root>
        <Table.Header>
          <Table.Row>
            <Table.Head>{$t('site.manage.columns.page')}</Table.Head>
            <Table.Head>{$t('site.manage.columns.path')}</Table.Head>
            <Table.Head>{$t('site.manage.columns.status')}</Table.Head>
            <Table.Head>{$t('site.manage.columns.last_edited')}</Table.Head>
            <Table.Head>{$t('site.manage.columns.nav')}</Table.Head>
            <Table.Head class="w-12"><span class="sr-only">{$t('site.manage.columns.actions')}</span></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#if !overview}
            {#each [0, 1, 2, 3, 4] as index (index)}
              <Table.Row>
                <Table.Cell><Skeleton class="h-9 w-48" /></Table.Cell>
                <Table.Cell><Skeleton class="h-4 w-28" /></Table.Cell>
                <Table.Cell><Skeleton class="h-5 w-20" /></Table.Cell>
                <Table.Cell><Skeleton class="h-9 w-32" /></Table.Cell>
                <Table.Cell><Skeleton class="h-5 w-8" /></Table.Cell>
                <Table.Cell><Skeleton class="size-8" /></Table.Cell>
              </Table.Row>
            {/each}
          {:else if visiblePages.length === 0}
            <Table.Row>
              <Table.Cell colspan={6} class="ui:text-muted-foreground py-10 text-center text-sm">
                {$t('site.manage.no_results')}
              </Table.Cell>
            </Table.Row>
          {:else}
            {#each visiblePages as page (page.id)}
              {@const isSystemPage = page.kind !== 'CUSTOM'}
              {@const statusKey = getPageStatusKey(page)}
              {@const editorName = findMemberLabel(page.updatedByProfileId, orgApi.teamMembers)}
              <Table.Row data-testid="site-page-row">
                <Table.Cell>
                  <div class="flex items-center gap-2">
                    {#if isSystemPage}
                      <LockIcon class="ui:text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                    {:else}
                      <FileTextIcon class="ui:text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                    {/if}
                    <div class="min-w-0">
                      <a href={editorHref(page.id)} class="block truncate font-medium hover:underline">
                        {page.title}
                      </a>
                      {#if isSystemPage}
                        <p class="ui:text-muted-foreground truncate text-xs">
                          {$t(`site.manage.kinds.${page.kind}`)}
                        </p>
                      {/if}
                    </div>
                  </div>
                </Table.Cell>
                <Table.Cell>
                  <code class="ui:text-muted-foreground text-xs">{formatPagePath(page.slug)}</code>
                </Table.Cell>
                <Table.Cell>
                  <Badge variant={STATUS_BADGE_VARIANTS[statusKey]}>
                    {$t(`site.manage.status.${statusKey}`)}
                  </Badge>
                </Table.Cell>
                <Table.Cell>
                  <div class="text-sm" title={formatFullDate(page.updatedAt)}>
                    <p>{formatRelativeTime(page.updatedAt)}</p>
                    {#if editorName}
                      <p class="ui:text-muted-foreground max-w-40 truncate text-xs">{editorName}</p>
                    {/if}
                  </div>
                </Table.Cell>
                <Table.Cell>
                  <Switch
                    checked={page.showInNav}
                    disabled={togglingPageId === page.id}
                    aria-label={$t('site.manage.columns.nav')}
                    onCheckedChange={(checked) => toggleShowInNav(page, checked)}
                  />
                </Table.Cell>
                <Table.Cell>
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger>
                      <IconButton variant="secondary" aria-label={$t('site.manage.columns.actions')}>
                        <EllipsisVerticalIcon size={16} />
                      </IconButton>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content align="end">
                      <DropdownMenu.Item onclick={() => openEditor(page.id)}>
                        <PencilIcon size={16} class="mr-2" />
                        {$t('site.manage.actions.edit')}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onclick={() => (settingsPage = page)}>
                        <SettingsIcon size={16} class="mr-2" />
                        {$t('site.manage.actions.settings')}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onclick={() => duplicatePage(page)} disabled={!canAddPages}>
                        <CopyIcon size={16} class="mr-2" />
                        {$t('site.manage.actions.duplicate')}
                      </DropdownMenu.Item>
                      {#if !isSystemPage}
                        <DropdownMenu.Separator />
                        <DropdownMenu.Item class="ui:text-destructive" onclick={() => (pageToDelete = page)}>
                          <Trash2Icon size={16} class="mr-2" />
                          {$t('site.manage.actions.delete')}
                        </DropdownMenu.Item>
                      {/if}
                    </DropdownMenu.Content>
                  </DropdownMenu.Root>
                </Table.Cell>
              </Table.Row>
            {/each}
          {/if}
        </Table.Body>
      </Table.Root>
    </div>
  {/if}
</div>

<AddPageDialog bind:open={isAddOpen} {takenSlugs} onCreated={openEditor} />

{#if settingsPage}
  <PageSettingsDialog
    page={settingsPage}
    {takenSlugs}
    onClose={() => (settingsPage = null)}
    onSaved={handleSettingsSaved}
  />
{/if}

<Dialog.Root open={pageToDelete !== null} onOpenChange={handleDeleteOpenChange}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('site.manage.delete.title')}</Dialog.Title>
      <Dialog.Description>
        {$t('site.manage.delete.description', { title: pageToDelete?.title ?? '' })}
      </Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (pageToDelete = null)} disabled={isDeleting}>
        {$t('site.manage.actions.cancel')}
      </Button>
      <Button variant="destructive" size="sm" onclick={confirmDelete} loading={isDeleting}>
        {$t('site.manage.actions.delete')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
