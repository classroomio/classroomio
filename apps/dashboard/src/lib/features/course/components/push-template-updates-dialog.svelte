<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import * as Alert from '@cio/ui/base/alert';
  import { t } from '$lib/utils/functions/translations';
  import { courseTemplateApi } from '../api';

  interface Props {
    open: boolean;
    templateId: string;
    onClose?: () => void;
  }

  let { open = $bindable(false), templateId, onClose }: Props = $props();

  const copies = $derived(courseTemplateApi.pushPreview ?? []);
  const pushable = $derived(copies.filter((copy) => copy.unitCount > 0 || copy.settingCount > 0));
  const blocked = $derived(
    copies.filter((copy) => copy.unitCount === 0 && copy.settingCount === 0 && copy.skippedTitles.length > 0)
  );

  $effect(() => {
    if (!open || !templateId) return;

    void courseTemplateApi.loadPushPreview(templateId);
  });

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      onClose?.();
    }
  }

  async function confirm() {
    await courseTemplateApi.pushUpdates(templateId);
    if (courseTemplateApi.success) {
      handleOpenChange(false);
    }
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content class="flex max-h-[85vh] max-w-lg flex-col overflow-hidden">
    <Dialog.Header>
      <Dialog.Title>{$t('course_templates.push.title')}</Dialog.Title>
      <Dialog.Description>{$t('course_templates.push.description')}</Dialog.Description>
    </Dialog.Header>

    <div class="min-h-0 flex-1 space-y-3 overflow-y-auto py-3">
      {#if courseTemplateApi.pushPreviewLoading}
        <p class="ui:text-muted-foreground text-sm">{$t('course_templates.push.loading')}</p>
      {:else if copies.length === 0}
        <p class="ui:text-muted-foreground text-sm">{$t('course_templates.push.empty')}</p>
      {:else}
        {#each pushable as copy (copy.courseId)}
          <div class="ui:border-border rounded-lg border p-3 text-sm">
            <p class="font-medium">{copy.organizationName}</p>
            <p class="ui:text-muted-foreground">{copy.courseTitle}</p>
            <p class="ui:text-muted-foreground mt-1">
              {$t('course_templates.push.will_update', { units: copy.unitCount, settings: copy.settingCount })}
            </p>
            {#if copy.skippedTitles.length > 0}
              <p class="ui:text-muted-foreground mt-1">
                {$t('course_templates.push.will_skip', { units: copy.skippedTitles.join(', ') })}
              </p>
            {/if}
          </div>
        {/each}

        {#if blocked.length > 0}
          <Alert.Root variant="warning">
            <Alert.Title>
              {$t('course_templates.push.blocked_title', { count: blocked.length })}
            </Alert.Title>
            <Alert.Description>
              {$t('course_templates.push.blocked_description')}
            </Alert.Description>
          </Alert.Root>
        {/if}
      {/if}
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => handleOpenChange(false)}>
        {$t('course_templates.push.cancel')}
      </Button>
      <Button
        onclick={confirm}
        disabled={pushable.length === 0 || courseTemplateApi.pushing}
        loading={courseTemplateApi.pushing}
      >
        {$t('course_templates.push.confirm', { count: pushable.length })}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
