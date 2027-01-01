<script lang="ts">
  import * as Alert from '@cio/ui/base/alert';
  import * as Table from '@cio/ui/base/table';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import DownloadIcon from '@lucide/svelte/icons/download';
  import { DATA_QUERY_DASHBOARD_EXAMPLES, DATA_QUERY_LIMITS } from '@cio/utils/constants/data-query';
  import { t } from '$lib/utils/functions/translations';
  import type { DataQueryApi } from '../api/data-query.svelte';
  import { formatCell, formatDuration, isNumericType } from '../utils/data-query-utils';
  import QueryErrorNotice from './query-error-notice.svelte';

  interface Props {
    api: DataQueryApi;
    onexample: (query: string) => void;
    onretry: () => void;
    onsuggest: (suggestion: string) => void;
    ongoto: (offset: number) => void;
  }

  let { api, onexample, onretry, onsuggest, ongoto }: Props = $props();

  const timeoutSeconds = DATA_QUERY_LIMITS.statementTimeoutMs / 1000;
  const result = $derived(api.status === 'done' ? api.result : null);
</script>

<section class="ui:border-border flex min-h-0 flex-1 flex-col rounded-lg border" data-testid="data-query-results">
  <div class="ui:border-border flex min-h-11 items-center gap-2.5 border-b px-3 py-2 text-sm">
    {#if api.status === 'running'}
      <Spinner class="size-4" />
      <span>{$t('automation.data.results.running')}</span>
      <Button size="sm" variant="outline" class="ml-auto" onclick={() => api.cancel()}>
        {$t('automation.data.results.cancel')}
      </Button>
    {:else if api.status === 'cancelled'}
      <span class="ui:text-muted-foreground">{$t('automation.data.results.cancelled')}</span>
    {:else if api.status === 'error'}
      <span class="ui:text-destructive">
        {api.queryError?.code === 'QUERY_TIMEOUT'
          ? $t('automation.data.results.stopped', { seconds: timeoutSeconds })
          : $t('automation.data.results.failed')}
      </span>
    {:else if result}
      <Badge variant={result.rowCount > 0 ? 'success' : 'secondary'}>{$t('automation.data.results.done')}</Badge>
      <span class="ui:text-muted-foreground">
        {$t('automation.data.results.summary', {
          count: result.rowCount.toLocaleString(),
          duration: formatDuration(result.durationMs)
        })}
      </span>
      {#if result.rowCount > 0}
        <Button
          size="sm"
          variant="outline"
          class="ml-auto"
          disabled={api.isExporting}
          onclick={() => api.exportCsv(api.ranQuery)}
          testId="data-query-export"
        >
          {#if api.isExporting}
            <Spinner class="size-3.5" />
          {:else}
            <DownloadIcon class="size-3.5" />
          {/if}
          {$t('automation.data.results.export')}
        </Button>
      {/if}
    {:else}
      <span class="ui:text-muted-foreground">{$t('automation.data.results.no_query')}</span>
    {/if}
  </div>

  <div class="min-h-0 flex-1 overflow-auto">
    {#if api.status === 'error' && api.queryError}
      <div class="p-3">
        <QueryErrorNotice error={api.queryError} query={api.ranQuery} {onretry} {onsuggest} {ongoto} />
      </div>
    {:else if result}
      {#if api.exportError}
        <div class="p-3 pb-0">
          <QueryErrorNotice error={api.exportError} query={api.ranQuery} onretry={() => api.exportCsv(api.ranQuery)} />
        </div>
      {/if}

      {#if result.truncated}
        <div class="p-3 pb-0">
          <Alert.Callout
            variant="warning"
            title={$t('automation.data.results.row_cap_title', { count: result.rowCount.toLocaleString() })}
            description={$t('automation.data.results.row_cap', {
              count: DATA_QUERY_LIMITS.maxExportRows.toLocaleString()
            })}
          />
        </div>
      {/if}

      {#if result.rowCount === 0}
        <p class="ui:text-muted-foreground p-6 text-center text-sm">{$t('automation.data.results.no_rows')}</p>
      {:else}
        <Table.Root class="text-xs">
          <Table.Header>
            <Table.Row>
              {#each result.columns as column, index (index)}
                <Table.Head class="font-mono {isNumericType(column.type) ? 'text-right' : ''}">{column.name}</Table.Head
                >
              {/each}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {#each result.rows as row, rowIndex (rowIndex)}
              <Table.Row>
                {#each row as value, index (index)}
                  <Table.Cell
                    class="max-w-80 truncate {isNumericType(result.columns[index]?.type ?? '')
                      ? 'text-right tabular-nums'
                      : ''}"
                    title={formatCell(value)}>{formatCell(value)}</Table.Cell
                  >
                {/each}
              </Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      {/if}
    {:else if api.status === 'idle'}
      <div class="mx-auto max-w-2xl p-6 text-center">
        <p class="font-medium">{$t('automation.data.results.empty_title')}</p>
        <p class="ui:text-muted-foreground mt-1 text-sm">{$t('automation.data.results.empty_description')}</p>
        <div class="mt-4 grid gap-2 text-left sm:grid-cols-2">
          {#each DATA_QUERY_DASHBOARD_EXAMPLES as example (example.id)}
            <button
              type="button"
              class="ui:border-border ui:hover:bg-accent rounded-md border px-3 py-2"
              onclick={() => onexample(example.query)}
            >
              <span class="block text-sm font-medium">{$t(`automation.data.examples.${example.id}.title`)}</span>
              <span class="ui:text-muted-foreground block text-xs">
                {$t(`automation.data.examples.${example.id}.description`)}
              </span>
            </button>
          {/each}
        </div>
      </div>
    {/if}
  </div>
</section>
