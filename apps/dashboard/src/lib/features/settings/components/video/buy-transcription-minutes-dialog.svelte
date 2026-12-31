<script lang="ts">
  import { page } from '$app/state';
  import { TRANSCRIPTION_PACKS } from '@cio/utils/plans';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import { Button } from '@cio/ui/base/button';
  import * as Item from '@cio/ui/base/item';
  import { buildTranscriptionCheckoutUrl } from '$features/settings/utils/billing-portal-utils';
  import { currentOrg } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    open: boolean;
  }

  let { open = $bindable(false) }: Props = $props();

  let packId = $state(TRANSCRIPTION_PACKS[1].id);
  let isRedirecting = $state(false);

  function continueToPayment() {
    if (!$currentOrg.id) return;

    isRedirecting = true;
    window.location.href = buildTranscriptionCheckoutUrl(packId, $currentOrg.id, page.url.pathname, page.url.origin);
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('settings.video.buy.title')}</Dialog.Title>
      <Dialog.Description>{$t('settings.video.buy.description')}</Dialog.Description>
    </Dialog.Header>

    <RadioGroup.Root bind:value={packId} class="flex flex-col gap-2">
      {#each TRANSCRIPTION_PACKS as pack (pack.id)}
        <Item.Root
          variant="outline"
          size="sm"
          class={packId === pack.id ? 'ui:border-primary' : ''}
          onclick={() => (packId = pack.id)}
        >
          <RadioGroup.Item value={pack.id} id="transcription-pack-{pack.id}" />
          <Item.Content>
            <Item.Title>{$t('settings.video.buy.hours', { hours: pack.minutes / 60 })}</Item.Title>
          </Item.Content>
          <Item.Actions>
            {#if pack.id === TRANSCRIPTION_PACKS[1].id}
              <span class="ui:text-muted-foreground mr-2 text-xs">{$t('settings.video.buy.popular')}</span>
            {/if}
            <span class="font-medium tabular-nums">${(pack.priceUsdCents / 100).toFixed(0)}</span>
          </Item.Actions>
        </Item.Root>
      {/each}
    </RadioGroup.Root>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>{$t('settings.video.buy.cancel')}</Button>
      <Button onclick={continueToPayment} loading={isRedirecting} data-testid="buy-transcription-minutes-continue">
        {$t('settings.video.buy.continue')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
