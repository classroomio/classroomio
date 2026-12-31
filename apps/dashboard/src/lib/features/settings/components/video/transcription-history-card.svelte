<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Table from '@cio/ui/base/table';
  import type { TranscriptionHistoryData } from '$features/settings/utils/types';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    history: TranscriptionHistoryData | null;
    loadingMore?: boolean;
    onLoadMore?: () => void;
  }

  let { history, loadingMore = false, onLoadMore }: Props = $props();

  const hasMore = $derived(Boolean(history?.hasMoreUsage || history?.hasMorePurchases));

  type HistoryRow = { id: string; date: string; label: string; detail: string; minutes: string; refunded: boolean };

  const rows = $derived.by<HistoryRow[]>(() => {
    if (!history) return [];

    const untitled = t.get('settings.video.history.untitled_video');
    const usageRows = history.usage.map((entry) => {
      const label = entry.assetTitle || untitled;
      const detail = [entry.orgName, entry.triggeredByName].filter(Boolean).join(' · ');
      const minutes = `−${entry.minutes.toLocaleString()}`;

      return { id: `usage-${entry.id}`, date: entry.createdAt, label, detail, minutes, refunded: false };
    });
    const purchaseRows = history.purchases.map((entry) => {
      const hours = entry.minutes / 60;
      const label = t.get('settings.video.history.purchase', { hours });
      const detail = `$${(entry.amountCents / 100).toFixed(2)}`;
      const minutes = `+${entry.minutes.toLocaleString()}`;
      const refunded = Boolean(entry.refundedAt);

      return { id: `purchase-${entry.id}`, date: entry.createdAt, label, detail, minutes, refunded };
    });

    return [...usageRows, ...purchaseRows].sort((left, right) => right.date.localeCompare(left.date));
  });

  function formatDate(value: string) {
    return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
</script>

<div>
  <div class="mb-3 flex items-baseline justify-between gap-2">
    <h3 class="text-lg font-semibold tracking-tight">{$t('settings.video.history.title')}</h3>
    <p class="ui:text-muted-foreground text-xs">{$t('settings.video.history.description')}</p>
  </div>

  <div class="rounded-md border">
    <Table.Root>
      <Table.Header>
        <Table.Row>
          <Table.Head>{$t('settings.video.history.date')}</Table.Head>
          <Table.Head>{$t('settings.video.history.item')}</Table.Head>
          <Table.Head class="text-right">{$t('settings.video.history.minutes')}</Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {#each rows as row (row.id)}
          <Table.Row>
            <Table.Cell class="ui:text-muted-foreground text-sm whitespace-nowrap">{formatDate(row.date)}</Table.Cell>
            <Table.Cell>
              <div class="flex flex-col">
                <span class="text-sm font-medium">{row.label}</span>
                <span class="ui:text-muted-foreground text-xs">
                  {row.detail}{row.refunded ? ` · ${$t('settings.video.history.refunded')}` : ''}
                </span>
              </div>
            </Table.Cell>
            <Table.Cell class="text-right text-sm font-medium tabular-nums {row.refunded ? 'line-through' : ''}">
              {row.minutes}
            </Table.Cell>
          </Table.Row>
        {:else}
          <Table.Row>
            <Table.Cell class="ui:text-muted-foreground py-8 text-center text-sm" colspan={3}>
              {$t('settings.video.history.empty')}
            </Table.Cell>
          </Table.Row>
        {/each}
      </Table.Body>
    </Table.Root>
  </div>

  {#if hasMore}
    <div class="mt-3 flex justify-center">
      <Button variant="outline" size="sm" disabled={loadingMore} onclick={onLoadMore}>
        {$t('settings.video.history.load_more')}
      </Button>
    </div>
  {/if}
</div>
