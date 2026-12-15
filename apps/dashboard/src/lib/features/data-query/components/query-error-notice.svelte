<script lang="ts">
  import * as Alert from '@cio/ui/base/alert';
  import { Button } from '@cio/ui/base/button';
  import AlertCircleIcon from '@lucide/svelte/icons/alert-circle';
  import ClockIcon from '@lucide/svelte/icons/clock';
  import { t } from '$lib/utils/functions/translations';
  import { offsetAt } from '../utils/data-query-utils';
  import type { DataQueryError } from '../utils/types';

  interface Props {
    error: DataQueryError;
    query: string;
    onsuggest?: (suggestion: string) => void;
    onretry?: () => void;
    ongoto?: (offset: number) => void;
  }

  let { error, query, onsuggest, onretry, ongoto }: Props = $props();

  const isBusy = $derived(error.code === 'QUERY_BUSY');
  const hasPosition = $derived(error.line !== undefined && error.column !== undefined);
  const sourceLine = $derived(hasPosition ? (query.split('\n')[error.line! - 1] ?? '') : '');
  const pointer = $derived(`${sourceLine}\n${' '.repeat(Math.max((error.column ?? 1) - 1, 0))}^`);

  let secondsLeft = $state(0);

  $effect(() => {
    const initial = error.retryAfterSeconds ?? 0;
    secondsLeft = initial;
    if (initial <= 0) return;

    const timer = setInterval(() => {
      secondsLeft = Math.max(secondsLeft - 1, 0);
      if (secondsLeft === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  });
</script>

<Alert.Root variant={isBusy ? 'warning' : 'destructive'} data-testid="data-query-error">
  {#if isBusy}
    <ClockIcon />
  {:else}
    <AlertCircleIcon />
  {/if}
  <Alert.Title>
    {$t(`automation.data.errors.${error.code ?? 'generic'}`)}
    {#if error.code}
      <span class="ml-1 font-mono text-xs font-normal opacity-80">
        {error.code}{#if hasPosition}
          · {$t('automation.data.error.position', { line: error.line, column: error.column })}{/if}
      </span>
    {/if}
  </Alert.Title>
  <Alert.Description class="space-y-2">
    {#if isBusy}
      <p>{$t('automation.data.error.busy')}</p>
      <div class="flex items-center gap-3">
        <span class="font-medium" aria-live="polite">
          {secondsLeft > 0
            ? $t('automation.data.error.retry_in', { seconds: secondsLeft })
            : $t('automation.data.error.retry_ready')}
        </span>
        {#if onretry}
          <Button size="sm" variant="outline" disabled={secondsLeft > 0} onclick={onretry}>
            {$t('automation.data.error.retry')}
          </Button>
        {/if}
      </div>
    {:else}
      <p>{error.message}</p>

      {#if hasPosition && sourceLine}
        <button
          type="button"
          class="ui:bg-muted ui:text-foreground block w-full overflow-x-auto rounded-md px-3 py-2 text-left font-mono text-xs whitespace-pre"
          title={$t('automation.data.error.go_to')}
          onclick={() => ongoto?.(offsetAt(query, error.line!, error.column!))}>{pointer}</button
        >
      {/if}

      {#if error.expected?.length}
        <p class="text-xs">
          {$t('automation.data.error.expected', { list: error.expected.join(', ') })}
        </p>
      {/if}

      {#if error.suggestions?.length && onsuggest}
        <div class="flex flex-wrap items-center gap-2">
          <span>{$t('automation.data.error.did_you_mean')}</span>
          {#each error.suggestions as suggestion (suggestion)}
            <Button size="sm" variant="outline" class="font-mono" onclick={() => onsuggest(suggestion)}>
              {suggestion}
            </Button>
          {/each}
        </div>
      {/if}

      {#if error.code === 'QUERY_TIMEOUT'}
        <p class="text-xs">{$t('automation.data.error.timeout_hint')}</p>
      {/if}
    {/if}
  </Alert.Description>
</Alert.Root>
