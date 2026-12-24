<script lang="ts">
  import type { TCreateKbPageFromBuiltInTemplate } from '@cio/utils/validation/kb';
  import * as Dialog from '@cio/ui/base/dialog';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { kbApi } from '../api';
  import type { KbTemplatePickerItem } from '../utils/types';
  import KbPageTemplatePicker from './kb-page-template-picker.svelte';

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
  let applyingKey = $state<string | null>(null);

  function applyItem(item: KbTemplatePickerItem) {
    const destination = { targetKbPageId: kbPageId, keepTitle };

    if (item.source === 'saved') {
      return kbApi.createKbPageFromTemplate(item.id, destination);
    }

    const templateId = item.id as TCreateKbPageFromBuiltInTemplate['templateId'];

    return kbApi.createFromBuiltInTemplate(templateId, destination);
  }

  async function handleUse(item: KbTemplatePickerItem) {
    if (applyingKey) return;

    applyingKey = item.key;
    let applied: unknown = null;

    try {
      const saved = await beforeApply();
      applied = saved ? await applyItem(item) : null;
    } catch (error) {
      console.error('Error applying template:', error);
    } finally {
      applyingKey = null;
    }

    if (!applied) {
      snackbar.error('kb.templates.apply_error');
      return;
    }

    open = false;
    snackbar.success('kb.templates.apply_success');
    await onApplied();
  }

  $effect(() => {
    if (open) {
      void kbApi.listTemplates();
    }
  });
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="flex h-[min(720px,90dvh)] min-h-0 max-w-6xl! flex-col gap-0 overflow-hidden p-0">
    <Dialog.Header class="shrink-0 border-b px-5 py-4">
      <Dialog.Title>{$t('kb.templates.apply_title')}</Dialog.Title>
      <Dialog.Description>{$t('kb.templates.apply_description')}</Dialog.Description>
    </Dialog.Header>
    {#if open}
      <KbPageTemplatePicker class="min-h-0 flex-1" {applyingKey} onUse={handleUse} />
    {/if}
  </Dialog.Content>
</Dialog.Root>
