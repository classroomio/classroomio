<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import type { LearningPathCourseItem } from '../../utils/types';

  interface Props {
    course: LearningPathCourseItem;
    isWorking: boolean;
    onHide: () => void;
    onRemove: () => void;
    onClose: () => void;
  }

  let { course, isWorking, onHide, onRemove, onClose }: Props = $props();

  let open = $state(true);

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      onClose();
    }
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{$t('learningPath.course_settings.remove.title', { course: course.title })}</Dialog.Title>
      <Dialog.Description>{$t('learningPath.course_settings.remove.description')}</Dialog.Description>
    </Dialog.Header>

    <Dialog.Footer class="sm:justify-between">
      {#if course.isActive}
        <Button size="sm" variant="secondary" onclick={onHide} disabled={isWorking}>
          {$t('learningPath.course_settings.remove.hide_instead')}
        </Button>
      {:else}
        <span></span>
      {/if}
      <div class="flex gap-2">
        <Button size="sm" variant="outline" onclick={() => handleOpenChange(false)} disabled={isWorking}>
          {$t('learningPath.course_settings.cancel')}
        </Button>
        <Button size="sm" variant="destructive" onclick={onRemove} loading={isWorking} disabled={isWorking}>
          {$t('learningPath.course_settings.remove.confirm')}
        </Button>
      </div>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
