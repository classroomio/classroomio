<script lang="ts">
  import * as Table from '@cio/ui/base/table';
  import type { TranscriptionHistoryData } from '$features/settings/utils/types';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    history: TranscriptionHistoryData | null;
  }

  let { history }: Props = $props();

  type HistoryRow = { id: string; date: string; label: string; detail: string; minutes: string; refunded: boolean };

  const rows = $derived.by<HistoryRow[]>(() => {
    if (!history) return [];

    const usageRows = history.usage.map((entry) => ({
      id: `usage-${entry.id}`,
      date: entry.createdAt,
      label: entry.assetTitle || t.get('settings.video.history.untitled_video'),
      detail: [entry.orgName, entry.triggeredByName].filter(Boolean).join(' · '),
      minutes: `−${entry.minutes.toLocaleString()}`,
      refunded: false
    }));
    const purchaseRows = history.purchases.map((entry) => ({
      id: `purchase-${entry.id}`,
      date: entry.createdAt,
      label: t.get('settings.video.history.purchase', { hours: entry.minutes / 60 }),
      detail: `$${(entry.amountCents / 100).toFixed(2)}`,
      minutes: `+${entry.minutes.toLocaleString()}`,
      refunded: Boolean(entry.refundedAt)
    }));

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
</div>
