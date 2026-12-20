<script lang="ts">
  import * as Card from '@cio/ui/base/card';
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
      label: entry.assetTitle || $t('settings.video.history.untitled_video'),
      detail: [entry.orgName, entry.triggeredByName].filter(Boolean).join(' · '),
      minutes: `−${entry.minutes.toLocaleString()}`,
      refunded: false
    }));
    const purchaseRows = history.purchases.map((entry) => ({
      id: `purchase-${entry.id}`,
      date: entry.createdAt,
      label: $t('settings.video.history.purchase', { hours: entry.minutes / 60 }),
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

<Card.Root>
  <Card.Header>
    <Card.Title>{$t('settings.video.history.title')}</Card.Title>
    <Card.Description>{$t('settings.video.history.description')}</Card.Description>
  </Card.Header>
  <Card.Content>
    {#if rows.length === 0}
      <p class="ui:text-muted-foreground text-sm">{$t('settings.video.history.empty')}</p>
    {:else}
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
              <Table.Cell class="whitespace-nowrap">{formatDate(row.date)}</Table.Cell>
              <Table.Cell>
                <p class="font-medium">{row.label}</p>
                <p class="ui:text-muted-foreground text-xs">
                  {row.detail}{row.refunded ? ` · ${$t('settings.video.history.refunded')}` : ''}
                </p>
              </Table.Cell>
              <Table.Cell class="text-right tabular-nums {row.refunded ? 'line-through' : ''}">{row.minutes}</Table.Cell
              >
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {/if}
  </Card.Content>
</Card.Root>
