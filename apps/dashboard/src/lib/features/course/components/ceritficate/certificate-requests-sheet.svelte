<script lang="ts">
  import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import * as Sheet from '@cio/ui/base/sheet';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import * as Table from '@cio/ui/base/table';
  import { IconButton } from '@cio/ui/custom/icon-button';

  import { t } from '$lib/utils/functions/translations';
  import { TablePagination } from '$features/ui';
  import { certificateRequestApi } from '$features/course/api';
  import type { CourseCertificateRequest } from '$features/course/utils/types';

  interface Props {
    courseId: string;
  }

  let { courseId }: Props = $props();

  const T = 'course.navItem.certificates.requests';

  let open = $state(false);
  let currentPage = $state(1);

  let listedCourseId = '';

  const requests = $derived(certificateRequestApi.requests);
  const pagination = $derived(certificateRequestApi.pagination);
  const requestCount = $derived(pagination?.total ?? 0);

  $effect(() => {
    if (!courseId || courseId === listedCourseId) return;

    listedCourseId = courseId;
    currentPage = 1;
    certificateRequestApi.resetRequests();
    void certificateRequestApi.listRequests(courseId, 1);
  });

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) return;

    currentPage = 1;
    void certificateRequestApi.listRequests(courseId, 1);
  }

  async function changePage(nextPage: number) {
    const applied = await certificateRequestApi.listRequests(courseId, nextPage);
    if (!applied) return;

    currentPage = nextPage;
  }

  function refresh() {
    void certificateRequestApi.listRequests(courseId, currentPage);
  }

  function formatRequestedAt(requestedAt: string) {
    try {
      return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(requestedAt)
      );
    } catch {
      return requestedAt;
    }
  }

  function getReasonLabel(request: CourseCertificateRequest) {
    return request.reason === 'PLAN' ? $t(`${T}.reason_plan`) : $t(`${T}.reason_disabled`);
  }
</script>

<Field.Legend class="flex items-center gap-2">
  {$t(`${T}.title`)}
  {#if requestCount > 0}
    <Badge aria-label={$t(`${T}.count`, { count: requestCount })} data-testid="certificate-requests-count">
      {requestCount}
    </Badge>
  {/if}
</Field.Legend>
<p class="text-muted-foreground text-sm">{$t(`${T}.description`)}</p>

<div>
  <Sheet.Root {open} onOpenChange={handleOpenChange}>
    <Sheet.Trigger>
      {#snippet child({ props })}
        <Button {...props} variant="secondary" size="sm" testId="certificate-requests-view">
          {$t(`${T}.view`)}
        </Button>
      {/snippet}
    </Sheet.Trigger>
    <Sheet.Content class="w-full sm:max-w-2xl" data-testid="certificate-requests">
      <Sheet.Header>
        <div class="flex items-start justify-between gap-2 pr-8">
          <div class="flex flex-col gap-1.5">
            <Sheet.Title>{$t(`${T}.title`)}</Sheet.Title>
            <Sheet.Description>{$t(`${T}.description`)}</Sheet.Description>
          </div>
          <IconButton
            variant="secondary"
            size="icon-sm"
            tooltip={$t('common.refresh')}
            aria-label={$t('common.refresh')}
            onclick={refresh}
          >
            <RefreshCwIcon />
          </IconButton>
        </div>
      </Sheet.Header>

      <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 pb-4">
        <div class="ui:border-border overflow-x-auto rounded-md border">
          <Table.Root>
            <Table.Header>
              <Table.Row>
                <Table.Head>{$t(`${T}.columns.student`)}</Table.Head>
                <Table.Head>{$t(`${T}.columns.reason`)}</Table.Head>
                <Table.Head>{$t(`${T}.columns.requested`)}</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {#if !requests}
                {#each [0, 1, 2] as index (index)}
                  <Table.Row>
                    {#each [0, 1, 2] as cell (cell)}
                      <Table.Cell><Skeleton class="h-4 w-full" /></Table.Cell>
                    {/each}
                  </Table.Row>
                {/each}
              {:else if requests.length === 0}
                <Table.Row>
                  <Table.Cell colspan={3} class="ui:text-muted-foreground py-8 text-center text-sm">
                    {$t(`${T}.empty`)}
                  </Table.Cell>
                </Table.Row>
              {:else}
                {#each requests as request (request.id)}
                  <Table.Row>
                    <Table.Cell>
                      <div class="flex flex-col">
                        <span class="font-medium">{request.fullname ?? request.email ?? ''}</span>
                        {#if request.fullname && request.email}
                          <span class="ui:text-muted-foreground text-xs">{request.email}</span>
                        {/if}
                      </div>
                    </Table.Cell>
                    <Table.Cell>
                      <Badge variant="outline">{getReasonLabel(request)}</Badge>
                    </Table.Cell>
                    <Table.Cell>{formatRequestedAt(request.requestedAt)}</Table.Cell>
                  </Table.Row>
                {/each}
              {/if}
            </Table.Body>
          </Table.Root>
        </div>

        {#if pagination && pagination.totalPages > 1}
          <TablePagination
            count={pagination.total}
            perPage={pagination.limit}
            page={currentPage}
            onPageChange={changePage}
          />
        {/if}
      </div>
    </Sheet.Content>
  </Sheet.Root>
</div>
