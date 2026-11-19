<script lang="ts">
  import DownloadIcon from '@lucide/svelte/icons/download';
  import InboxIcon from '@lucide/svelte/icons/inbox';
  import { Button } from '@cio/ui/base/button';
  import * as Page from '@cio/ui/base/page';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import * as Table from '@cio/ui/base/table';
  import { Empty } from '@cio/ui/custom/empty';
  import SortSelect from '$features/ui/sort-select.svelte';
  import TablePagination from '$features/ui/table-pagination.svelte';
  import { t } from '$lib/utils/functions/translations';
  import { page } from '$app/state';
  import { currentOrg } from '$lib/utils/store/org';
  import { siteApi } from '$features/site/api/site.svelte';
  import { siteFormsApi } from '$features/site/api/site-forms.svelte';
  import type { ListSiteFormSubmissionsQuery, SiteFormSubmission } from '$features/site/utils/types';
  import FormSubmissionDialog from '$features/site/components/manage/form-submission-dialog.svelte';
  import {
    collectFormBlocks,
    downloadBlob,
    formatRelativeTime,
    summarizeSubmission,
    type FormBlockOption
  } from '$features/site/components/manage/manage-utils';

  const ALL = 'all';

  let pageFilter = $state(ALL);
  let formFilter = $state(ALL);
  let knownBlocks = $state<FormBlockOption[]>([]);
  let selectedSubmission = $state<SiteFormSubmission | null>(null);
  let isExporting = $state(false);
  let loadedOrgId = '';

  const pages = $derived(siteApi.overview?.pages ?? []);
  const submissions = $derived(siteFormsApi.submissions);
  const pageTitleById = $derived(new Map(pages.map((page) => [page.id, page.title])));

  const pageOptions = $derived([
    { value: ALL, label: $t('site.forms.filters.all_pages') },
    ...pages.map((page) => ({ value: page.id, label: page.title }))
  ]);
  const formOptions = $derived([
    { value: ALL, label: $t('site.forms.filters.all_forms') },
    ...knownBlocks
      .filter((block) => pageFilter === ALL || block.pageId === pageFilter)
      .map((block) => ({ value: block.blockId, label: getFormLabel(block.pageId, block.blockId) }))
  ]);

  function getPageTitle(pageId: string | null) {
    if (!pageId) return $t('site.forms.deleted_page');

    return pageTitleById.get(pageId) ?? $t('site.forms.deleted_page');
  }

  function getFormLabel(pageId: string | null, blockId: string) {
    return `${getPageTitle(pageId)} · ${blockId}`;
  }

  function getFilters() {
    const filters: { pageId?: string; blockId?: string } = {};

    if (pageFilter !== ALL) filters.pageId = pageFilter;

    if (formFilter !== ALL) filters.blockId = formFilter;

    return filters;
  }

  async function loadSubmissions(pageNumber: number) {
    const filters = getFilters();
    const query: ListSiteFormSubmissionsQuery = {
      ...filters,
      page: String(pageNumber),
      limit: String(siteFormsApi.limit)
    };

    await siteFormsApi.loadSubmissions(query);
    knownBlocks = collectFormBlocks(siteFormsApi.submissions ?? [], knownBlocks);
  }

  function handlePageFilterChange(value: string) {
    pageFilter = value;
    formFilter = ALL;
    void loadSubmissions(1);
  }

  function handleFormFilterChange(value: string) {
    formFilter = value;
    void loadSubmissions(1);
  }

  async function exportCsv() {
    isExporting = true;

    const blob = await siteFormsApi.exportCsv(getFilters());

    isExporting = false;

    if (blob) downloadBlob(blob, 'form-submissions.csv');
  }

  $effect(() => {
    const organizationId = $currentOrg.id;

    if (!organizationId || $currentOrg.siteName !== page.params.slug || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    void loadSubmissions(1);

    if (!siteApi.overview) void siteApi.load();
  });
</script>

<Page.Body>
  {#snippet child()}
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <SortSelect
            options={pageOptions}
            value={pageFilter}
            class="min-w-44"
            onValueChange={handlePageFilterChange}
          />
          <SortSelect
            options={formOptions}
            value={formFilter}
            class="min-w-44"
            onValueChange={handleFormFilterChange}
          />
        </div>
        <Button variant="secondary" size="sm" onclick={exportCsv} loading={isExporting} data-testid="site-forms-export">
          <DownloadIcon class="size-4" />
          {$t('site.forms.export_csv')}
        </Button>
      </div>

      {#if submissions && submissions.length === 0}
        <Empty
          title={$t('site.forms.empty.title')}
          description={$t('site.forms.empty.description')}
          icon={InboxIcon}
          variant="page"
        />
      {:else}
        <div class="ui:border-border overflow-x-auto rounded-lg border">
          <Table.Root>
            <Table.Header>
              <Table.Row>
                <Table.Head>{$t('site.forms.columns.received')}</Table.Head>
                <Table.Head>{$t('site.forms.columns.page')}</Table.Head>
                <Table.Head>{$t('site.forms.columns.submission')}</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {#if !submissions}
                {#each [0, 1, 2, 3, 4] as index (index)}
                  <Table.Row>
                    <Table.Cell><Skeleton class="h-4 w-24" /></Table.Cell>
                    <Table.Cell><Skeleton class="h-4 w-32" /></Table.Cell>
                    <Table.Cell><Skeleton class="h-4 w-64" /></Table.Cell>
                  </Table.Row>
                {/each}
              {:else}
                {#each submissions as submission (submission.id)}
                  <Table.Row
                    class="cursor-pointer"
                    tabindex={0}
                    onclick={() => (selectedSubmission = submission)}
                    onkeydown={(event: KeyboardEvent) => event.key === 'Enter' && (selectedSubmission = submission)}
                    data-testid="site-form-submission-row"
                  >
                    <Table.Cell class="whitespace-nowrap">{formatRelativeTime(submission.createdAt)}</Table.Cell>
                    <Table.Cell class="whitespace-nowrap">{getPageTitle(submission.pageId)}</Table.Cell>
                    <Table.Cell class="max-w-md truncate">{summarizeSubmission(submission.fields)}</Table.Cell>
                  </Table.Row>
                {/each}
              {/if}
            </Table.Body>
          </Table.Root>
        </div>

        {#if submissions && siteFormsApi.total > siteFormsApi.limit}
          <TablePagination
            count={siteFormsApi.total}
            perPage={siteFormsApi.limit}
            page={siteFormsApi.page}
            onPageChange={loadSubmissions}
          />
        {/if}
      {/if}
    </div>
  {/snippet}
</Page.Body>

{#if selectedSubmission}
  <FormSubmissionDialog
    submission={selectedSubmission}
    pageTitle={getPageTitle(selectedSubmission.pageId)}
    onClose={() => (selectedSubmission = null)}
  />
{/if}
