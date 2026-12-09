<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    open?: boolean;
    onConfirm: () => void;
  }

  let { open = $bindable(false), onConfirm }: Props = $props();

  function handleConfirm() {
    onConfirm();
    open = false;
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="w-[calc(100%-2rem)] max-w-md! p-4">
    <Dialog.Header>
      <Dialog.Title>{$t('learningPath.settings.access.dialog.title')}</Dialog.Title>
      <Dialog.Description>{$t('learningPath.settings.access.dialog.description')}</Dialog.Description>
    </Dialog.Header>

    <ul class="ui:text-muted-foreground list-disc space-y-1 pl-5 text-sm">
      <li>{$t('learningPath.settings.access.dialog.progress_kept')}</li>
      <li>{$t('learningPath.settings.access.dialog.other_access')}</li>
      <li>{$t('learningPath.settings.access.dialog.reminders')}</li>
      <li>{$t('learningPath.settings.access.dialog.save_to_apply')}</li>
    </ul>

    <Dialog.Footer>
      <Button size="sm" variant="outline" onclick={() => (open = false)}>
        {$t('learningPath.settings.access.dialog.cancel')}
      </Button>
      <Button size="sm" onclick={handleConfirm} testId="path-settings-pause-confirm">
        {$t('learningPath.settings.access.dialog.confirm')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
