<script lang="ts">
  import HistoryIcon from '@lucide/svelte/icons/history';
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Page from '@cio/ui/base/page';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Empty } from '@cio/ui/custom/empty';
  import { orgApi } from '$features/org/api/org.svelte';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { page } from '$app/state';
  import { currentOrg } from '$lib/utils/store/org';
  import { siteApi } from '$features/site/api/site.svelte';
  import type { SiteRevision } from '$features/site/utils/types';
  import {
    findMemberLabel,
    formatFullDate,
    formatRelativeTime,
    getRevisionPageTitles
  } from '$features/site/components/manage/manage-utils';

  const PAGE_SIZE = 20;

  let nextPageNumber = $state(2);
  let isLoadingMore = $state(false);
  let previewRevision = $state<SiteRevision | null>(null);
  let revisionToRestore = $state<SiteRevision | null>(null);
  let isRestoring = $state(false);
  let loadedOrgId = '';

  const revisions = $derived(siteApi.revisions);
  const pages = $derived(siteApi.overview?.pages ?? []);
  const isPaid = $derived(siteApi.overview?.plan.isPaid ?? false);
  const previewPages = $derived(previewRevision ? getRevisionPageTitles(previewRevision, pages) : null);

  function getRevisionTitle(revision: SiteRevision) {
    return revision.label?.trim() || $t('site.history.default_label');
  }

  function getAuthor(revision: SiteRevision) {
    return findMemberLabel(revision.publishedByProfileId, orgApi.teamMembers);
  }

  async function loadMore() {
    isLoadingMore = true;

    const result = await siteApi.loadRevisions(nextPageNumber, PAGE_SIZE);

    isLoadingMore = false;

    if (result) nextPageNumber += 1;
  }

  async function confirmRestore() {
    if (!revisionToRestore) return;

    isRestoring = true;

    const result = await siteApi.restoreRevision(revisionToRestore.id);

    isRestoring = false;

    if (!result) return;

    revisionToRestore = null;
    previewRevision = null;
    snackbar.success('site.snackbar.restored');
  }

  function handleRestoreOpenChange(isOpen: boolean) {
    if (!isOpen && !isRestoring) revisionToRestore = null;
  }

  $effect(() => {
    const organizationId = $currentOrg.id;

    if (!organizationId || $currentOrg.siteName !== page.params.slug || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    nextPageNumber = 2;
    void siteApi.loadRevisions(1, PAGE_SIZE);
    void orgApi.getOrgTeam();

    if (!siteApi.overview) void siteApi.load();
  });
</script>

<Page.Body>
  {#snippet child()}
    <div class="flex flex-col gap-4">
      <div>
        <p class="ui:text-muted-foreground max-w-2xl text-sm">{$t('site.history.description')}</p>
        {#if siteApi.overview}
          <p class="ui:text-muted-foreground mt-1 text-xs">
            {isPaid ? $t('site.history.retention_paid') : $t('site.history.retention_basic')}
          </p>
        {/if}
      </div>

      {#if !revisions && siteApi.error && !siteApi.isLoading}
        <Empty title={$t('site.manage.load_failed')} description={siteApi.error} variant="page">
          <Button size="sm" onclick={() => siteApi.loadRevisions(1, PAGE_SIZE)}>
            {$t('site.manage.actions.retry')}
          </Button>
        </Empty>
      {:else if revisions && revisions.length === 0}
        <Empty
          title={$t('site.history.empty.title')}
          description={$t('site.history.empty.description')}
          icon={HistoryIcon}
          variant="page"
        />
      {:else}
        <ul class="ui:border-border divide-y rounded-lg border">
          {#if !revisions}
            {#each [0, 1, 2, 3] as index (index)}
              <li class="flex items-center justify-between gap-4 p-4">
                <div class="grid gap-2">
                  <Skeleton class="h-4 w-56" />
                  <Skeleton class="h-3 w-40" />
                </div>
                <Skeleton class="h-8 w-40" />
              </li>
            {/each}
          {:else}
            {#each revisions as revision (revision.id)}
              {@const author = getAuthor(revision)}
              <li class="flex flex-wrap items-center justify-between gap-4 p-4" data-testid="site-revision-row">
                <div class="min-w-0">
                  <p class="truncate text-sm font-medium">{getRevisionTitle(revision)}</p>
                  <p class="ui:text-muted-foreground text-xs" title={formatFullDate(revision.createdAt)}>
                    {formatRelativeTime(revision.createdAt)}{#if author}
                      · {author}{/if}
                    · {$t('site.history.changed_pages', { count: revision.changedPageIds.length })}
                  </p>
                </div>
                <div class="flex items-center gap-2">
                  <Button variant="outline" size="sm" onclick={() => (previewRevision = revision)}>
                    {$t('site.history.preview')}
                  </Button>
                  <Button size="sm" onclick={() => (revisionToRestore = revision)}>
                    <RotateCcwIcon class="size-4" />
                    {$t('site.history.restore')}
                  </Button>
                </div>
              </li>
            {/each}
          {/if}
        </ul>

        {#if siteApi.hasMoreRevisions}
          <div class="flex justify-center">
            <Button variant="outline" size="sm" onclick={loadMore} loading={isLoadingMore}>
              {$t('site.history.load_more')}
            </Button>
          </div>
        {/if}
      {/if}
    </div>
  {/snippet}
</Page.Body>

<Dialog.Root open={previewRevision !== null} onOpenChange={(isOpen) => !isOpen && (previewRevision = null)}>
  <Dialog.Content class="sm:max-w-lg">
    {#if previewRevision && previewPages}
      <Dialog.Header>
        <Dialog.Title>{getRevisionTitle(previewRevision)}</Dialog.Title>
        <Dialog.Description>{formatFullDate(previewRevision.createdAt)}</Dialog.Description>
      </Dialog.Header>

      <div class="grid gap-3">
        <p class="text-sm">
          {$t('site.history.preview_summary', {
            changed: previewRevision.changedPageIds.length,
            total: previewRevision.pageCount
          })}
        </p>

        {#if previewPages.titles.length > 0}
          <div class="flex flex-wrap gap-2">
            {#each previewPages.titles as title (title)}
              <Badge variant="secondary">{title}</Badge>
            {/each}
          </div>
        {/if}

        {#if previewPages.deletedCount > 0}
          <p class="ui:text-muted-foreground text-xs">
            {$t('site.history.deleted_pages', { count: previewPages.deletedCount })}
          </p>
        {/if}

        <p class="ui:text-muted-foreground text-xs">{$t('site.history.restore_note')}</p>
      </div>

      <Dialog.Footer>
        <Button variant="outline" size="sm" onclick={() => (previewRevision = null)}>
          {$t('site.manage.actions.close')}
        </Button>
        <Button size="sm" onclick={() => (revisionToRestore = previewRevision)}>
          <RotateCcwIcon class="size-4" />
          {$t('site.history.restore')}
        </Button>
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root open={revisionToRestore !== null} onOpenChange={handleRestoreOpenChange}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('site.history.confirm.title')}</Dialog.Title>
      <Dialog.Description>
        {$t('site.history.confirm.description', {
          date: revisionToRestore ? formatFullDate(revisionToRestore.createdAt) : ''
        })}
      </Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (revisionToRestore = null)} disabled={isRestoring}>
        {$t('site.manage.actions.cancel')}
      </Button>
      <Button size="sm" onclick={confirmRestore} loading={isRestoring}>{$t('site.history.restore')}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
