<script lang="ts">
  import * as Avatar from '@cio/ui/base/avatar';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { CompactLoader } from '@cio/ui/custom/compact-loader';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import * as InputGroup from '@cio/ui/base/input-group';
  import * as Table from '@cio/ui/base/table';
  import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
  import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
  import SearchIcon from '@lucide/svelte/icons/search';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { TENANT_ROOT_DOMAIN } from '@cio/utils/constants';

  import { accountApi } from '$features/account/api/account.svelte';
  import {
    buildOrganizationRows,
    filterOrganizationRows,
    formatLastActive,
    getOrganizationHue,
    sortOrganizationRows,
    type OrganizationSort,
    type OrganizationSortKey
  } from '$features/account/utils/organization-rows';
  import { getPrimaryOrgName } from '$features/org/utils/add-organization-utils';
  import { currentOrg, isPrimaryOrganization, managedOrgs } from '$lib/utils/store/org';
  import { snackbar } from '$features/ui/snackbar/store';
  import { shortenName } from '$lib/utils/functions/string';
  import { t } from '$lib/utils/functions/translations';

  let confirmDeleteId = $state<string | null>(null);
  let searchQuery = $state('');
  let sort = $state<OrganizationSort>({ key: 'learners', direction: -1 });

  let loadedForOrgId: string | null = null;

  $effect(() => {
    const orgId = $currentOrg.id;
    if (!orgId || orgId === loadedForOrgId) return;

    loadedForOrgId = orgId;
    accountApi.listOrganizations();
    accountApi.loadUsage();
  });

  const usage = $derived(accountApi.usage);
  const rows = $derived(buildOrganizationRows(accountApi.organizations, usage));
  const visibleRows = $derived(sortOrganizationRows(filterOrganizationRows(rows, searchQuery), sort));
  const totalLearners = $derived(rows.reduce((sum, row) => sum + row.learnerCount, 0));
  const learnerLimit = $derived(usage?.learnerLimit ?? null);

  function toggleSort(key: OrganizationSortKey) {
    sort = sort.key === key ? { key, direction: sort.direction === 1 ? -1 : 1 } : { key, direction: -1 };
  }

  function getSiteAddress(siteName: string) {
    return `${siteName}.${TENANT_ROOT_DOMAIN}`;
  }

  async function copySiteAddress(siteName: string) {
    await navigator.clipboard.writeText(getSiteAddress(siteName));
    snackbar.success('snackbar.account.siteAddressCopied');
  }

  async function onDelete(id: string) {
    await accountApi.deleteOrganization(id);
    confirmDeleteId = null;
  }
</script>

{#snippet sortHead(key: OrganizationSortKey, label: string, class_?: string)}
  <Table.Head class="text-muted-foreground text-xs font-medium tracking-wide {class_}">
    <button type="button" class="inline-flex items-center gap-1 uppercase" onclick={() => toggleSort(key)}>
      {label}
      {#if sort.key === key}
        {#if sort.direction === -1}<ArrowDownIcon class="size-3" />{:else}<ArrowUpIcon class="size-3" />{/if}
      {/if}
    </button>
  </Table.Head>
{/snippet}

{#if !$currentOrg.id}
  <CompactLoader label={$t('common.loading')} />
{:else if !$isPrimaryOrganization}
  <div class="ui:text-muted-foreground rounded border p-4">
    {$t('account.organizations.secondary_billing_notice', {
      primaryName: getPrimaryOrgName($currentOrg, $managedOrgs)
    })}
  </div>
{:else}
  <div class="flex w-full max-w-3xl flex-col gap-5 px-2">
    {#if rows.length > 0}
      <div class="rounded-xl border p-4 shadow-xs">
        <div class="flex items-baseline justify-between">
          <p class="font-semibold">{$t('account.organizations.learners_across_account')}</p>
          <p class="ui:text-muted-foreground text-sm tabular-nums">
            {#if learnerLimit !== null}
              {$t('account.organizations.learners_of_limit', {
                used: totalLearners.toLocaleString(),
                allowance: learnerLimit.toLocaleString()
              })}
            {:else}
              {totalLearners.toLocaleString()}
            {/if}
          </p>
        </div>

        <div class="bg-muted mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
          {#each rows as row (row.id)}
            <div
              title="{row.name}: {row.learnerCount}"
              style="width: {Math.max(
                2,
                (row.learnerCount / (totalLearners || 1)) * 100
              )}%; background: oklch(.62 .17 {getOrganizationHue(row.id)})"
            ></div>
          {/each}
        </div>

        <div class="ui:text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {#each rows as row (row.id)}
            <span class="inline-flex items-center gap-1.5">
              <span class="size-2 rounded-sm" style="background: oklch(.62 .17 {getOrganizationHue(row.id)})"></span>
              {row.name.split(':')[0]}
              {row.learnerCount}
            </span>
          {/each}
        </div>
      </div>
    {/if}

    <div class="flex items-center justify-between gap-4">
      <InputGroup.Root class="max-w-60">
        <InputGroup.Addon>
          <SearchIcon />
        </InputGroup.Addon>
        <InputGroup.Input bind:value={searchQuery} placeholder={$t('account.organizations.search_placeholder')} />
      </InputGroup.Root>
    </div>

    {#if accountApi.isLoading && rows.length === 0}
      <CompactLoader label={$t('common.loading')} />
    {:else if visibleRows.length === 0}
      <p class="ui:text-muted-foreground rounded border p-4 text-sm">{$t('account.organizations.no_results')}</p>
    {:else}
      <div class="overflow-hidden rounded-xl border shadow-xs">
        <Table.Root>
          <Table.Header>
            <Table.Row>
              {@render sortHead('name', $t('account.organizations.column_organization'))}
              {@render sortHead('learners', $t('account.organizations.column_learners'), 'text-right')}
              {@render sortHead('courses', $t('account.organizations.column_courses'), 'text-right')}
              <Table.Head class="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                {$t('account.organizations.column_last_active')}
              </Table.Head>
              <Table.Head class="w-12"></Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {#each visibleRows as row (row.id)}
              {@const lastActive = formatLastActive(row.lastActiveAt)}
              <Table.Row>
                <Table.Cell>
                  <div class="flex items-center gap-3">
                    <Avatar.Root class="flex size-9 shrink-0 items-center justify-center rounded-lg">
                      <Avatar.Image src={row.avatarUrl} alt={row.name} />
                      <Avatar.Fallback class="rounded-lg text-xs">{shortenName(row.name)}</Avatar.Fallback>
                    </Avatar.Root>
                    <div class="min-w-0">
                      <div class="flex items-center gap-2">
                        <span class="max-w-60 truncate font-medium" title={row.name}>{row.name}</span>
                        {#if row.isPrimary}
                          <Badge variant="secondary">{$t('account.organizations.primary_badge')}</Badge>
                        {/if}
                        {#if row.readOnlyUntil}
                          <Badge variant="outline" class="text-yellow-700"
                            >{$t('account.organizations.read_only_badge')}</Badge
                          >
                        {/if}
                      </div>
                      <div class="ui:text-muted-foreground text-sm">{row.siteName}</div>
                    </div>
                  </div>
                </Table.Cell>
                <Table.Cell class="text-right tabular-nums">{row.learnerCount}</Table.Cell>
                <Table.Cell class="text-right tabular-nums">{row.courseCount}</Table.Cell>
                <Table.Cell class="ui:text-muted-foreground">
                  {lastActive ?? $t('account.organizations.never_active')}
                </Table.Cell>
                <Table.Cell class="text-right">
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger>
                      {#snippet child({ props })}
                        <Button
                          {...props}
                          variant="ghost"
                          size="icon"
                          aria-label={$t('account.organizations.actions_label', { name: row.name })}
                        >
                          <EllipsisIcon />
                        </Button>
                      {/snippet}
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content align="end">
                      <DropdownMenu.Item
                        onclick={() => window.open(`https://${getSiteAddress(row.siteName)}`, '_blank', 'noopener')}
                      >
                        <ExternalLinkIcon />
                        {$t('account.organizations.open_organization')}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onclick={() => copySiteAddress(row.siteName)}>
                        <CopyIcon />
                        {$t('account.organizations.copy_site_address')}
                      </DropdownMenu.Item>
                      {#if !row.isPrimary}
                        <DropdownMenu.Separator />
                        <DropdownMenu.Item variant="destructive" onclick={() => (confirmDeleteId = row.id)}>
                          <Trash2Icon />
                          {$t('account.organizations.delete_action')}
                        </DropdownMenu.Item>
                      {/if}
                    </DropdownMenu.Content>
                  </DropdownMenu.Root>
                </Table.Cell>
              </Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      </div>
    {/if}
  </div>
{/if}

<Dialog.Root open={confirmDeleteId !== null} onOpenChange={(open) => !open && (confirmDeleteId = null)}>
  <Dialog.Content>
    <Dialog.Header>
      <Dialog.Title>{$t('account.organizations.delete_confirm_title')}</Dialog.Title>
    </Dialog.Header>
    <p class="ui:text-muted-foreground">{$t('account.organizations.delete_confirm_body')}</p>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (confirmDeleteId = null)}>{$t('account.organizations.cancel')}</Button>
      <Button
        variant="destructive"
        onclick={() => confirmDeleteId && onDelete(confirmDeleteId)}
        loading={accountApi.isLoading}
        disabled={accountApi.isLoading}
      >
        {$t('account.organizations.delete_action')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
