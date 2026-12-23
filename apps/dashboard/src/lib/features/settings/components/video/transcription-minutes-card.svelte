<script lang="ts">
  import * as Card from '@cio/ui/base/card';
  import { Button } from '@cio/ui/base/button';
  import * as Item from '@cio/ui/base/item';
  import { Progress } from '@cio/ui/base/progress';
  import type { TranscriptionSummaryData } from '$features/settings/utils/types';
  import { usagePercent } from '@cio/utils/plans';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    summary: TranscriptionSummaryData | null;
    onBuy: () => void;
  }

  let { summary, onBuy }: Props = $props();

  const includedPercent = $derived(
    summary?.monthlyMinutes ? usagePercent(summary.monthlyMinutesUsed, summary.monthlyMinutes) : 0
  );

  const includedLeft = $derived(
    summary?.monthlyMinutes ? Math.max(0, summary.monthlyMinutes - summary.monthlyMinutesUsed) : 0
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
      <Card.Description>
        {$t('settings.video.minutes.available', {
          minutes: summary && summary.availableMinutes !== null ? summary.availableMinutes.toLocaleString() : '—'
        })}
        · {$t('settings.video.minutes.shared')}
      </Card.Description>
    </div>
    {#if summary?.canBuyMinutes}
      <Button variant="outline" onclick={onBuy} data-testid="buy-transcription-minutes">
        {$t('settings.video.minutes.buy')}
      </Button>
    {/if}
  </Card.Header>
  <Card.Content class="grid grid-cols-1 gap-3 md:grid-cols-2">
    {#if !summary}
      <p class="ui:text-muted-foreground text-sm">—</p>
    {:else if summary.availableMinutes === null}
      <Item.Root variant="muted" class="flex-col items-stretch gap-2">
        <Item.Content class="flex flex-col gap-1">
          <Item.Description>{$t('settings.video.minutes.included')}</Item.Description>
          <Item.Title class="text-2xl font-semibold">{$t('settings.video.minutes.unlimited')}</Item.Title>
        </Item.Content>
        <p class="ui:text-muted-foreground text-xs">
          {$t('settings.video.minutes.used_this_month', { minutes: summary.minutesUsedThisMonth.toLocaleString() })}
        </p>
      </Item.Root>
    {:else}
      <Item.Root variant="muted" class="flex-col items-stretch gap-2">
        <Item.Content class="flex flex-col gap-1">
          <Item.Description>{$t('settings.video.minutes.included')}</Item.Description>
          <Item.Title class="text-2xl font-semibold tabular-nums" data-testid="transcription-minutes-available">
            {$t('settings.video.minutes.minutes', { minutes: includedLeft.toLocaleString() })}
          </Item.Title>
        </Item.Content>
        {#if summary.monthlyMinutes}
          <Progress value={includedPercent} />
          <div class="ui:text-muted-foreground flex items-center justify-between gap-2 text-xs">
            <span>
              {$t('settings.video.minutes.included_used', {
                used: summary.monthlyMinutesUsed.toLocaleString(),
                total: summary.monthlyMinutes.toLocaleString()
              })}
            </span>
            <span>{$t('settings.video.minutes.resets_on', { date: resetDate })}</span>
          </div>
        {:else}
          <p class="ui:text-muted-foreground text-xs">{$t('settings.video.minutes.no_included')}</p>
        {/if}
      </Item.Root>

      <Item.Root variant="muted" class="flex-col items-stretch gap-2">
        <Item.Content class="flex flex-col gap-1">
          <Item.Description>{$t('settings.video.minutes.purchased')}</Item.Description>
          <Item.Title class="text-2xl font-semibold tabular-nums">
            {$t('settings.video.minutes.minutes', { minutes: summary.purchasedMinutes.toLocaleString() })}
          </Item.Title>
        </Item.Content>
        <div class="ui:text-muted-foreground flex items-center justify-between gap-2 text-xs">
          <span>{$t('settings.video.minutes.purchased_hint')}</span>
          {#if summary.pendingMinutes > 0}
            <span>{$t('settings.video.minutes.pending', { minutes: summary.pendingMinutes.toLocaleString() })}</span>
          {/if}
        </div>
      </Item.Root>

      {#if summary.monthlyMinutes === null}
        <p class="ui:text-muted-foreground text-xs md:col-span-2">
          {$t('settings.video.minutes.unlimited_hint')}
        </p>
      {/if}
      {#if !summary.canBuyMinutes}
        <p class="ui:text-muted-foreground text-xs md:col-span-2">{$t('settings.video.minutes.upgrade_to_buy')}</p>
      {/if}
    {/if}
  </Card.Content>
</Card.Root>
