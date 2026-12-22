<script lang="ts">
  import type { TCreateKbPageFromCourseTemplate } from '@cio/utils/validation/kb';
  import * as Dialog from '@cio/ui/base/dialog';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { kbApi } from '../api';
  import KbPageTemplatesGallery from './kb-page-templates-gallery.svelte';

  interface Props {
    open?: boolean;
    kbPageId: string;
    /** Keeps the page's own title instead of taking the template's. */
    keepTitle: boolean;
    /** Saves pending edits first; returns false to cancel. */
    beforeApply: () => Promise<boolean>;
    onApplied: () => void | Promise<void>;
  }

  let { open = $bindable(false), kbPageId, keepTitle, beforeApply, onApplied }: Props = $props();
  let applyingTemplateId = $state<string | null>(null);

  async function apply(templateId: string, run: () => Promise<unknown>) {
    if (applyingTemplateId) return;

    applyingTemplateId = templateId;
    let applied: unknown = null;

    try {
      const saved = await beforeApply();
      applied = saved ? await run() : null;
    } catch (error) {
      console.error('Error applying template:', error);
    } finally {
      applyingTemplateId = null;
    }

    if (!applied) {
      snackbar.error('kb.templates.apply_error');
      return;
    }

    open = false;
    snackbar.success('kb.templates.apply_success');
    await onApplied();
  }

  function handleUseCourseTemplate(templateId: TCreateKbPageFromCourseTemplate['templateId']) {
    void apply(templateId, () => kbApi.createFromCourseTemplate(templateId, { targetKbPageId: kbPageId, keepTitle }));
  }

  function handleUseOrgTemplate(templateKbPageId: string) {
    void apply(templateKbPageId, () =>
      kbApi.createKbPageFromTemplate(templateKbPageId, { targetKbPageId: kbPageId, keepTitle })
    );
  }

  $effect(() => {
    if (open) {
      void kbApi.listTemplates();
    }
  });
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="flex max-h-[85vh] max-w-4xl flex-col gap-0 overflow-hidden p-0">
    <Dialog.Header class="border-b px-6 py-5">
      <Dialog.Title>{$t('kb.templates.apply_title')}</Dialog.Title>
      <Dialog.Description>{$t('kb.templates.apply_description')}</Dialog.Description>
    </Dialog.Header>
    <div class="min-h-0 flex-1 overflow-y-auto px-6 py-5">
      <KbPageTemplatesGallery
        {applyingTemplateId}
        onUseCourseTemplate={handleUseCourseTemplate}
        onUseOrgTemplate={handleUseOrgTemplate}
      />
    </div>
  </Dialog.Content>
</Dialog.Root>
