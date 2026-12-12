<script lang="ts">
  import CopyIcon from '@lucide/svelte/icons/copy';
  import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import LockIcon from '@lucide/svelte/icons/lock';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import SettingsIcon from '@lucide/svelte/icons/settings-2';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import type { SitePageSummary } from '../../utils/types';
  import AddPageDialog from './add-page-dialog.svelte';
  import PageSettingsForm from './page-settings-form.svelte';
  import { getPageStatus, isSystemPage, type PageStatusKind } from './utils/page-status';
  import { formatPagePath } from './utils/page-slug';

  const session = getSiteEditorContext();

  const statusVariants: Record<PageStatusKind, 'outline' | 'success' | 'warning'> = {
    draft: 'outline',
    published: 'success',
    changed: 'warning'
  };

  let isAddDialogOpen = $state(false);
  let duplicateSourceId = $state<string | undefined>(undefined);
  let settingsPageId = $state<string | null>(null);
  let pageToDelete = $state<SitePageSummary | null>(null);
  let isDeleting = $state(false);

  function openAddDialog(sourceId?: string) {
    duplicateSourceId = sourceId;
    isAddDialogOpen = true;
  }

  function toggleSettings(pageId: string) {
    settingsPageId = settingsPageId === pageId ? null : pageId;
  }

  function handleDeleteDialogChange(isOpen: boolean) {
    if (!isOpen && !isDeleting) pageToDelete = null;
  }

  async function confirmDelete() {
    if (!pageToDelete) return;

    isDeleting = true;

    const deletedPageId = pageToDelete.id;
    const isDeleted = await session.deletePage(deletedPageId);

    isDeleting = false;

    if (!isDeleted) return;

    if (settingsPageId === deletedPageId) settingsPageId = null;

    pageToDelete = null;
  }
</script>

<div class="flex flex-col gap-3 p-3">
  <div class="flex items-center justify-between gap-2">
    <h2 class="text-sm font-semibold">{$t('site.pages.heading')}</h2>
    <Button size="sm" variant="outline" onclick={() => openAddDialog()}>
      <PlusIcon class="size-4" />
      {$t('site.pages.add_page')}
    </Button>
  </div>

  {#if session.pages.length === 0}
    <p class="ui:text-muted-foreground py-8 text-center text-sm">{$t('site.pages.empty')}</p>
  {:else}
    <ul class="flex flex-col gap-1">
      {#each session.pages as page (page.id)}
        {@const isCurrent = session.page?.id === page.id}
        {@const isSystem = isSystemPage(page)}
        {@const status = getPageStatus(page)}
        <li class="rounded-md border {isCurrent ? 'ui:border-primary ui:bg-accent/40' : ''}">
          <div class="group/row flex items-center gap-1 p-1.5">
            <button
              type="button"
              class="ui:focus-visible:ring-ring flex min-w-0 flex-1 items-start gap-2 rounded-sm p-1 text-left outline-none focus-visible:ring-2"
              aria-current={isCurrent ? 'page' : undefined}
              onclick={() => session.openPage(page.id)}
            >
              <span class="ui:text-muted-foreground mt-0.5 shrink-0">
                {#if isSystem}
                  <LockIcon class="size-4" />
                  <span class="sr-only">{$t('site.pages.system_page')}</span>
                {:else}
                  <FileTextIcon class="size-4" />
                {/if}
              </span>
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="truncate text-sm font-medium">{page.title}</span>
                <span class="ui:text-muted-foreground truncate font-mono text-xs">{formatPagePath(page.slug)}</span>
              </span>
            </button>

            <Badge variant={statusVariants[status]} class="shrink-0">{$t(`site.pages.status.${status}`)}</Badge>

            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                {#snippet child({ props })}
                  <Button
                    {...props}
                    variant="secondary"
                    size="icon-xs"
                    class="ui:bg-transparent ui:shadow-none shrink-0"
                    title={$t('site.pages.more_actions', { name: page.title })}
                    aria-label={$t('site.pages.more_actions', { name: page.title })}
                  >
                    <EllipsisIcon class="size-4" />
                  </Button>
                {/snippet}
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item onclick={() => toggleSettings(page.id)}>
                  <SettingsIcon class="size-4" />
                  {$t('site.pages.settings')}
                </DropdownMenu.Item>
                <DropdownMenu.Item onclick={() => openAddDialog(page.id)}>
                  <CopyIcon class="size-4" />
                  {$t('site.pages.duplicate')}
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant="destructive" disabled={isSystem} onclick={() => (pageToDelete = page)}>
                  <Trash2Icon class="size-4" />
                  {$t('common.delete')}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>

          {#if settingsPageId === page.id}
            <div class="border-t p-3">
              <PageSettingsForm pageId={page.id} />
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

{#if isAddDialogOpen}
  <AddPageDialog duplicateFromPageId={duplicateSourceId} onClose={() => (isAddDialogOpen = false)} />
{/if}

<Dialog.Root open={pageToDelete !== null} onOpenChange={handleDeleteDialogChange}>
  <Dialog.Content class="max-w-sm">
    <Dialog.Header>
      <Dialog.Title>{$t('site.pages.delete.title')}</Dialog.Title>
      <Dialog.Description>
        {$t('site.pages.delete.description', { title: pageToDelete?.title ?? '' })}
      </Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" size="sm" disabled={isDeleting} onclick={() => (pageToDelete = null)}>
        {$t('common.cancel')}
      </Button>
      <Button variant="destructive" size="sm" loading={isDeleting} disabled={isDeleting} onclick={confirmDelete}>
        {$t('common.delete')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
