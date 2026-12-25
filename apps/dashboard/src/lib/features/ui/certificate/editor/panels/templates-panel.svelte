<script lang="ts">
  import {
    CERTIFICATE_TEMPLATES,
    type CertificateDocument,
    type CertificatePluginSource,
    type CertificateTemplateId
  } from '@cio/certificates';
  import { ZCertificateDocument } from '@cio/utils/validation/course';
  import type { ParameterizedCertificateEditorStore } from '../store/certificate-editor-store.svelte';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { cn } from '@cio/ui/tools';
  import { PluginSlotRenderer } from '$features/plugins/components';
  import type { PluginActionEvent } from '$features/plugins/utils/types';
  import TemplateThumb from './template-thumb.svelte';

  interface Props {
    store?: ParameterizedCertificateEditorStore;
    courseId?: string;
    value: CertificateTemplateId;
    onSelect: (id: CertificateTemplateId) => void;
    disabled?: boolean;
    customDesignActive?: boolean;
  }

  let { store, courseId = '', value, onSelect, disabled = false, customDesignActive = false }: Props = $props();

  function applyDesign(rawDesign: unknown, source: CertificatePluginSource) {
    if (!store) return;

    const parsed = ZCertificateDocument.safeParse(rawDesign);
    if (!parsed.success) {
      snackbar.error('certificate.editor.save_failed');
      return;
    }

    const validDoc: CertificateDocument = {
      ...(parsed.data as CertificateDocument),
      templateSourceId: source.templateSourceId,
      templateName: source.templateName
    };
    store.setCustomDocument(validDoc, source);
    snackbar.success('certificate.editor.saved');
  }

  function handlePluginAction(detail: PluginActionEvent) {
    if (detail.target === 'certificate.templates' && detail.action === 'apply') {
      const payloadData = (detail.data ?? {}) as Record<string, unknown>;
      const design = payloadData.document ?? payloadData.design ?? payloadData;
      const templateSourceId = typeof payloadData.id === 'string' ? payloadData.id : undefined;
      const templateName = typeof payloadData.name === 'string' ? payloadData.name : undefined;
      applyDesign(design, {
        kind: 'plugin',
        pluginId: detail.pluginId,
        installationId: detail.installationId,
        pluginVersion: detail.version,
        templateSourceId,
        templateName
      });
    }
  }
</script>

<div class="grid grid-cols-2 gap-3">
  {#each CERTIFICATE_TEMPLATES as template (template.id)}
    {@const isActive = !customDesignActive && template.id === value}
    <button
      type="button"
      class={cn(
        'group ui:border-border relative aspect-[1.4/1] overflow-hidden rounded-md border bg-white text-left transition-transform',
        'hover:-translate-y-0.5 hover:shadow-md',
        isActive && 'ui:border-primary ui:ring-primary -translate-y-0.5 shadow-md ring-2',
        disabled && 'cursor-not-allowed opacity-60 hover:translate-y-0 hover:shadow-none'
      )}
      {disabled}
      aria-pressed={isActive}
      onclick={() => onSelect(template.id)}
    >
      <TemplateThumb id={template.id} />
      <span
        class={cn(
          'absolute right-0 bottom-0 left-0 px-2 py-1 text-center text-[9px] font-medium tracking-[0.18em] uppercase',
          isActive ? 'ui:bg-primary ui:text-primary-foreground' : 'ui:bg-foreground ui:text-background'
        )}
      >
        {template.label}
      </span>
    </button>
  {/each}
</div>

<p class="ui:text-muted-foreground mt-4 text-xs">
  {$t('certificate.editor.templates_hint')}
</p>

{#if courseId && store}
  <div class="ui:border-border mt-6 border-t pt-4">
    <PluginSlotRenderer
      target="certificate.templates"
      resource={{
        type: 'course',
        id: courseId,
        selectedTemplateId: store.customDocument?.templateSourceId,
        selectedTemplateName: store.customDocument?.templateName,
        selectedTemplateDocument: store.customDocument
      }}
      onAction={handlePluginAction}
    />
  </div>
{/if}
