<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    open: boolean;
    videoTitle: string;
    neededMinutes: number | null;
    minutesLeft: number | null;
    isRetranscribe: boolean;
    onConfirm: () => void;
  }

  let { open = $bindable(false), videoTitle, neededMinutes, minutesLeft, isRetranscribe, onConfirm }: Props = $props();

  const usageLine = $derived.by(() => {
    if (neededMinutes === null) {
      return $t('course.navItem.lessons.materials.tabs.video.transcription.confirm_unknown_length');
    }

    if (minutesLeft === null) {
      return $t('course.navItem.lessons.materials.tabs.video.transcription.confirm_uses', { minutes: neededMinutes });
    }

    return $t('course.navItem.lessons.materials.tabs.video.transcription.confirm_uses_left', {
      minutes: neededMinutes,
      left: Math.max(0, minutesLeft - neededMinutes)
    });
  });

  function confirm() {
    open = false;
    onConfirm();
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>
        {isRetranscribe
          ? $t('course.navItem.lessons.materials.tabs.video.transcription.confirm_retranscribe_title')
          : $t('course.navItem.lessons.materials.tabs.video.transcription.confirm_title')}
      </Dialog.Title>
      <Dialog.Description class="flex flex-col gap-2">
        <span class="font-medium">{videoTitle}</span>
        <span>{usageLine}</span>
        {#if isRetranscribe}
          <span>{$t('course.navItem.lessons.materials.tabs.video.transcription.confirm_retranscribe_warning')}</span>
        {/if}
      </Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>
        {$t('course.navItem.lessons.materials.tabs.video.transcription.cancel')}
      </Button>
      <Button onclick={confirm} data-testid="transcribe-confirm">
        {isRetranscribe
          ? $t('course.navItem.lessons.materials.tabs.video.transcription.retranscribe')
          : $t('course.navItem.lessons.materials.tabs.video.transcription.transcribe')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
