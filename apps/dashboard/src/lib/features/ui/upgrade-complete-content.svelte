<script lang="ts">
  import XIcon from '@lucide/svelte/icons/x';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';

  import { t } from '$lib/utils/functions/translations';

  interface Props {
    planLabel: string;
    startHref: string;
    plansHref: string;
    onClose: () => void;
  }

  let { planLabel, startHref, plansHref, onClose }: Props = $props();
</script>

<Dialog.Content
  overlayClass="ui:z-dialog-elevated!"
  showCloseButton={false}
  class="ui:z-dialog-elevated! flex! max-h-[96dvh] w-[min(520px,96vw)]! max-w-[520px]! min-w-0! flex-col gap-0! overflow-hidden overflow-y-auto rounded-2xl! border-0! bg-[#0233BD]! p-0! text-white sm:min-h-[600px]"
  data-testid="upgrade-complete"
>
  <div class="relative h-[200px] w-full shrink-0 sm:h-[260px]">
    <img
      src="/images/upgrade-team-devfest.webp"
      alt={$t('pricing.modal.complete.photo_alt')}
      class="block size-full object-cover object-[center_42%]"
    />
    <Button
      variant="ghost"
      size="icon"
      class="absolute top-3.5 right-3.5 size-9 rounded-[10px] bg-[#FDFBF7] text-[#17140F] hover:bg-[#F1EEE7] hover:text-[#17140F]"
      aria-label={$t('pricing.modal.close')}
      onclick={onClose}
    >
      <XIcon class="size-4" aria-hidden="true" />
    </Button>
  </div>
  <div class="flex grow flex-col gap-6 px-6 pt-7 pb-8 sm:px-9">
    <div class="flex flex-col gap-3">
      <p class="font-mono text-xs font-medium tracking-[0.12em] text-[#ADC3FF] uppercase">
        {$t('pricing.modal.complete.label')}
      </p>
      <Dialog.Title class="text-[30px] leading-[1.12] font-bold tracking-[-0.03em] text-white">
        {$t('pricing.modal.complete.title', { plan: planLabel })}
      </Dialog.Title>
      <Dialog.Description class="text-[15px] leading-[1.55] text-[#D6DEFF]">
        {$t('pricing.modal.complete.body')}
      </Dialog.Description>
    </div>
    <div class="mt-auto flex flex-wrap items-center gap-5">
      <Button
        size="lg"
        variant="secondary"
        class="bg-[#F4F4F5] text-[#17140F] hover:bg-[#E4E4E7]"
        href={startHref}
        onclick={onClose}
      >
        {$t('pricing.modal.complete.start')}
      </Button>
      <Button
        variant="link"
        class="h-auto p-0 text-sm font-medium text-white no-underline! transition-colors hover:text-[#ADC3FF]"
        href={plansHref}
        onclick={onClose}
      >
        {$t('pricing.modal.complete.see_included')}
      </Button>
    </div>
  </div>
</Dialog.Content>
