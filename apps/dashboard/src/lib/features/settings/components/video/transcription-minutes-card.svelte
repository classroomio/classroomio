<script lang="ts">
  import * as Card from '@cio/ui/base/card';
  import { Button } from '@cio/ui/base/button';
  import { Progress } from '@cio/ui/base/progress';
  import type { TranscriptionSummaryData } from '$features/settings/utils/types';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    summary: TranscriptionSummaryData | null;
    onBuy: () => void;
  }

  let { summary, onBuy }: Props = $props();

  const includedPercent = $derived(
    summary?.monthlyMinutes ? Math.min(100, Math.round((summary.monthlyMinutesUsed / summary.monthlyMinutes) * 100)) : 0
  );

  const resetDate = $derived(
    summary
      ? new Date(summary.periodEnd).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      : ''
  );
</script>

<Card.Root>
  <Card.Header class="flex flex-row items-start justify-between gap-4">
    <div class="flex flex-col gap-1.5">
      <Card.Title>{$t('settings.video.minutes.title')}</Card.Title>
      <Card.Description>{$t('settings.video.minutes.shared')}</Card.Description>
    </div>
    {#if summary?.canBuyMinutes}
      <Button variant="outline" onclick={onBuy} data-testid="buy-transcription-minutes">
        {$t('settings.video.minutes.buy')}
      </Button>
    {/if}
  </Card.Header>
  <Card.Content>
    {#if !summary}
      <p class="ui:text-muted-foreground text-sm">—</p>
    {:else if summary.availableMinutes === null}
      <p class="text-2xl font-semibold">{$t('settings.video.minutes.unlimited')}</p>
      <p class="ui:text-muted-foreground mt-1 text-xs">
        {$t('settings.video.minutes.used_this_month', { minutes: summary.minutesUsedThisMonth.toLocaleString() })}
      </p>
    {:else}
      <p class="text-2xl font-semibold" data-testid="transcription-minutes-available">
        {$t('settings.video.minutes.available', { minutes: summary.availableMinutes.toLocaleString() })}
      </p>
      <div class="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div>
          <p class="text-sm font-medium">{$t('settings.video.minutes.included')}</p>
          {#if summary.monthlyMinutes}
            <Progress value={includedPercent} class="mt-2" />
            <p class="ui:text-muted-foreground mt-2 text-xs">
              {$t('settings.video.minutes.included_used', {
                used: summary.monthlyMinutesUsed.toLocaleString(),
                total: summary.monthlyMinutes.toLocaleString()
              })}
              · {$t('settings.video.minutes.resets_on', { date: resetDate })}
            </p>
          {:else}
            <p class="ui:text-muted-foreground mt-1 text-xs">{$t('settings.video.minutes.no_included')}</p>
          {/if}
        </div>
        <div>
          <p class="text-sm font-medium">{$t('settings.video.minutes.purchased')}</p>
          <p class="mt-1 text-lg font-semibold tabular-nums">
            {$t('settings.video.minutes.minutes', { minutes: summary.purchasedMinutes.toLocaleString() })}
          </p>
          <p class="ui:text-muted-foreground text-xs">{$t('settings.video.minutes.purchased_hint')}</p>
        </div>
      </div>
      {#if summary.pendingMinutes > 0}
        <p class="ui:text-muted-foreground mt-4 text-xs">
          {$t('settings.video.minutes.pending', { minutes: summary.pendingMinutes.toLocaleString() })}
        </p>
      {/if}
      {#if !summary.canBuyMinutes}
        <p class="ui:text-muted-foreground mt-4 text-xs">{$t('settings.video.minutes.upgrade_to_buy')}</p>
      {/if}
    {/if}
  </Card.Content>
</Card.Root>
