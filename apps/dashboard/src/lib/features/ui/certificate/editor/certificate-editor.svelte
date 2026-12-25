<script lang="ts">
  import {
    CERTIFICATE_TEMPLATES,
    type CertificateDesign,
    type CertificatePresentation,
    type CertificateRenderData,
    type CertificateTemplateId,
    type StoredCertificateRecord
  } from '@cio/certificates';
  import { Certificate } from '@cio/ui';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import LayersIcon from '@lucide/svelte/icons/layers';
  import TypeIcon from '@lucide/svelte/icons/type';
  import PaletteIcon from '@lucide/svelte/icons/palette';
  import DownloadIcon from '@lucide/svelte/icons/download';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { CERTIFICATE_PREVIEW_SEQ, CERTIFICATE_SEQ_TAIL_LENGTH, formatCertificateId } from '@cio/utils/functions';
  import { UnsavedChanges } from '$features/ui';
  import { snackbar } from '$features/ui/snackbar/store';

  import CertificateEditorHeader from './certificate-editor-header.svelte';
  import TemplatesPanel from './panels/templates-panel.svelte';
  import ContentPanel from './panels/content-panel.svelte';
  import ColorsPanel from './panels/colors-panel.svelte';
  import ExportPanel from './panels/export-panel.svelte';
  import { showCertificatePreviewError } from '../certificate-download';
  import {
    ParameterizedCertificateEditorStore,
    type CertificateEditorPanel
  } from './store/certificate-editor-store.svelte';

  interface Props {
    title: string;
    description: string;
    backHref: string;
    initialDesign: CertificateDesign;
    onSave: (design: CertificateDesign, presentation?: CertificatePresentation) => Promise<boolean>;
    locked: boolean;
    courseId?: string;
    storedCertificate?: StoredCertificateRecord | null;
    sampleData?: Partial<CertificateRenderData>;
    onDownloadPdf?: () => Promise<void>;
    onDownloadPng?: () => Promise<void>;
    onPrint?: (printWindow: Window | null) => Promise<void>;
    /** Course certificates carry a verification code and QR; shows the sample code, QR position and status preview. */
    verifiable?: boolean;
    /** Number of characters `{seq}` renders to on the issued certificate. */
    idSeqLength?: number;
  }

  let {
    title,
    description,
    backHref,
    initialDesign,
    onSave,
    locked,
    courseId,
    storedCertificate = null,
    sampleData,
    onDownloadPdf,
    onDownloadPng,
    onPrint,
    verifiable = false,
    idSeqLength = CERTIFICATE_SEQ_TAIL_LENGTH
  }: Props = $props();

  const store = new ParameterizedCertificateEditorStore();

  let isInitialized = false;

  $effect.pre(() => {
    if (!isInitialized || !store.isDirty) {
      store.init(initialDesign, onSave, storedCertificate);
      isInitialized = true;
    }
  });

  async function handleExport(action?: () => Promise<void>): Promise<void> {
    if (store.isDirty) {
      const saved = await store.save();

      if (!saved) return;
    }

    await action?.();
  }

  function handleDownloadPdfExport(): Promise<void> {
    return handleExport(onDownloadPdf);
  }

  function handleDownloadPngExport(): Promise<void> {
    return handleExport(onDownloadPng);
  }

  async function handlePrintExport(): Promise<void> {
    // Open synchronously in the click handler: anything opened after the
    // save roundtrip below can lose user activation and be popup-blocked.
    const printWindow = window.open('', '_blank');

    if (!printWindow) {
      showCertificatePreviewError();
      return;
    }

    if (store.isDirty) {
      const saved = await store.save();

      if (!saved) {
        printWindow.close();
        return;
      }
    }

    try {
      await onPrint?.(printWindow);
    } catch (error) {
      printWindow.close();
      throw error;
    }
  }

  const activeTemplateMeta = $derived(
    CERTIFICATE_TEMPLATES.find((tpl) => tpl.id === store.draft.templateId) ?? CERTIFICATE_TEMPLATES[0]
  );
  const customDesignActive = $derived(store.presentationMode === 'document');
  const activeTemplateLabel = $derived(
    customDesignActive
      ? (store.customDocument?.templateName ??
          store.customDocument?.templateId ??
          store.customDocument?.rendererTemplateId ??
          activeTemplateMeta.label)
      : activeTemplateMeta.label
  );

  const previewPresentation = $derived(store.toPresentation());
  const previewDesign = $derived(store.toDesign());

  let editorPreviewStatus = $state<'valid' | 'expired' | 'revoked'>('valid');
  const sampleVerification = $derived(
    verifiable ? { verifyCode: 'ABCD-EF01', verifyUrl: 'https://classroomio.com/verify?code=ABCD-EF01' } : {}
  );

  const sampleRenderData = $derived({
    recipientName: sampleData?.recipientName || $profile.fullname || $t('certificate.editor.sample_recipient'),
    courseName: title || $t('certificate.editor.sample_course'),
    courseDescription: store.draft.descriptionOverride || description || $t('certificate.editor.sample_description'),
    orgName: $currentOrg.name || $t('certificate.editor.sample_org'),
    orgLogoUrl: $currentOrg.avatarUrl || undefined,
    date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: '2-digit' }),
    certificateId: formatCertificateId(
      store.draft.idFormat || undefined,
      CERTIFICATE_PREVIEW_SEQ,
      new Date(),
      idSeqLength
    ),
    ...sampleVerification,
    ...sampleData
  });

  function navVariant(panel: CertificateEditorPanel) {
    return store.activePanel === panel ? ('default' as const) : ('ghost' as const);
  }

  function setActive(panel: CertificateEditorPanel) {
    if (customDesignActive && (panel === 'content' || panel === 'colors')) return;

    store.activePanel = panel;
  }

  function focusField(targetId: string, attempts = 5) {
    const field = (document.getElementById(targetId) ||
      document.querySelector(`[name="${targetId}"]`)) as HTMLElement | null;
    if (field) {
      field.focus();
      if ((field as HTMLInputElement).select) (field as HTMLInputElement).select();
      field.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (attempts > 0) {
      setTimeout(() => focusField(targetId, attempts - 1), 50);
    }
  }

  function handleCertEdit(key: string, fixed?: string) {
    if (key === 'fixed') {
      const messages: Record<string, string> = {
        org: t.get('certificate.editor.toast_org'),
        title: t.get('certificate.editor.toast_title'),
        recipient: t.get('certificate.editor.toast_recipient'),
        verify: t.get('certificate.editor.toast_verify')
      };
      snackbar.info((fixed && messages[fixed]) || t.get('certificate.editor.toast_generic'));
      return;
    }

    let targetId: string | null = null;
    if (key === 'subtitle') targetId = 'field-subtitle';
    else if (key === 'description') targetId = 'field-description';
    else if (key === 'idFormat') targetId = 'field-idFormat';
    else if (key.startsWith('sig:')) {
      const signatoryIndex = Number(key.split(':')[1]);
      if (!isNaN(signatoryIndex)) {
        targetId = `field-sig-${signatoryIndex}-name`;
        if (!store.draft.signatories[signatoryIndex]?.enabled) {
          store.draft.signatories[signatoryIndex].enabled = true;
        }
      }
    }

    store.activePanel = 'content';

    if (!targetId) return;

    focusField(targetId);
  }

  function handleBackgroundClick() {
    store.activePanel = 'colors';
  }
</script>

<UnsavedChanges hasUnsavedChanges={store.isDirty} onAbandon={() => store.reset()} />
<div class="ui:bg-background ui:text-foreground flex h-dvh flex-col">
  <CertificateEditorHeader
    {title}
    {backHref}
    templateLabel={activeTemplateLabel}
    isDirty={store.isDirty}
    isSaving={store.isSaving}
    isSignatureUploading={store.isSignatureUploading}
    {locked}
    onSave={() => store.save()}
    onDiscard={() => store.reset()}
  />

  <div class="flex min-h-0 flex-1">
    <nav
      class="ui:border-border ui:bg-secondary flex w-14 shrink-0 flex-col items-center gap-1.5 border-r py-3"
      aria-label={$t('certificate.editor.sections')}
    >
      <IconButton
        type="button"
        variant={navVariant('templates')}
        tooltip={$t('certificate.editor.panel_templates')}
        tooltipSide="right"
        aria-label={$t('certificate.editor.panel_templates')}
        aria-current={store.activePanel === 'templates' ? 'page' : undefined}
        onclick={() => setActive('templates')}
      >
        <LayersIcon class="size-4" />
      </IconButton>
      <IconButton
        type="button"
        variant={navVariant('content')}
        tooltip={$t('certificate.editor.panel_content')}
        tooltipSide="right"
        aria-label={$t('certificate.editor.panel_content')}
        aria-current={store.activePanel === 'content' ? 'page' : undefined}
        disabled={customDesignActive}
        onclick={() => setActive('content')}
      >
        <TypeIcon class="size-4" />
      </IconButton>
      <IconButton
        type="button"
        variant={navVariant('colors')}
        tooltip={$t('certificate.editor.panel_colors')}
        tooltipSide="right"
        aria-label={$t('certificate.editor.panel_colors')}
        aria-current={store.activePanel === 'colors' ? 'page' : undefined}
        disabled={customDesignActive}
        onclick={() => setActive('colors')}
      >
        <PaletteIcon class="size-4" />
      </IconButton>
      <IconButton
        type="button"
        variant={navVariant('export')}
        tooltip={$t('certificate.editor.panel_export')}
        tooltipSide="right"
        aria-label={$t('certificate.editor.panel_export')}
        aria-current={store.activePanel === 'export' ? 'page' : undefined}
        onclick={() => setActive('export')}
      >
        <DownloadIcon class="size-4" />
      </IconButton>
    </nav>

    <aside class="ui:border-border ui:bg-card flex w-[min(100%,380px)] shrink-0 flex-col border-r">
      <div class="ui:border-border border-b px-5 py-4">
        {#if store.activePanel === 'templates'}
          <h2 class="text-sm font-semibold">{$t('certificate.editor.panel_templates')}</h2>
          <p class="ui:text-muted-foreground mt-1 text-xs">
            {$t('certificate.editor.panel_templates_subtitle')}
          </p>
        {:else if store.activePanel === 'content'}
          <h2 class="text-sm font-semibold">{$t('certificate.editor.panel_content')}</h2>
          <p class="ui:text-muted-foreground mt-1 text-xs">
            {$t('certificate.editor.panel_content_subtitle')}
          </p>
        {:else if store.activePanel === 'colors'}
          <h2 class="text-sm font-semibold">{$t('certificate.editor.panel_colors')}</h2>
          <p class="ui:text-muted-foreground mt-1 text-xs">
            {$t('certificate.editor.panel_colors_subtitle')}
          </p>
        {:else if store.activePanel === 'export'}
          <h2 class="text-sm font-semibold">{$t('certificate.editor.panel_export')}</h2>
          <p class="ui:text-muted-foreground mt-1 text-xs">
            {$t('certificate.editor.panel_export_subtitle')}
          </p>
        {/if}
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {#if store.activePanel === 'templates'}
          <TemplatesPanel
            {store}
            {courseId}
            {customDesignActive}
            value={store.draft.templateId}
            disabled={locked}
            onSelect={(id: CertificateTemplateId) => store.setTemplate(id)}
          />
        {:else if store.activePanel === 'content'}
          <ContentPanel {store} disabled={locked} {verifiable} {idSeqLength} />
        {:else if store.activePanel === 'colors'}
          <ColorsPanel value={store.draft.accentColor} disabled={locked} onSelect={(color) => store.setAccent(color)} />
        {:else if store.activePanel === 'export'}
          <ExportPanel
            disabled={locked}
            onDownloadPdf={handleDownloadPdfExport}
            onDownloadPng={handleDownloadPngExport}
            onPrint={handlePrintExport}
          />
        {/if}
      </div>
    </aside>

    <section
      class="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-auto bg-zinc-100 bg-[radial-gradient(circle,#d4d4d8_1px,transparent_1px)] [background-size:18px_18px] dark:bg-zinc-950 dark:bg-[radial-gradient(circle,rgba(113,113,122,0.4)_1px,transparent_1px)]"
      aria-label={$t('certificate.editor.preview')}
    >
      <div
        class="bg-card text-muted-foreground pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-full border px-3 py-1 text-xs shadow-md"
      >
        {$t('certificate.editor.click_to_edit')}
      </div>
      <div class="flex min-h-0 flex-1 items-center justify-center p-6 sm:p-10 lg:p-14">
        <div
          class="relative w-full max-w-[900px]"
          style:opacity={editorPreviewStatus === 'revoked' ? '0.55' : editorPreviewStatus === 'expired' ? '0.8' : '1'}
          style:filter={editorPreviewStatus === 'revoked' ? 'grayscale(1)' : 'none'}
        >
          <Certificate.Preview
            design={previewDesign}
            presentation={previewPresentation}
            data={sampleRenderData}
            showControls
            onEdit={handleCertEdit}
            onBackgroundClick={handleBackgroundClick}
          />
          {#if editorPreviewStatus === 'revoked'}
            <div class="pointer-events-none absolute inset-0 grid place-items-center">
              <span
                class="border-destructive text-destructive rotate-[-12deg] rounded-lg border-[5px] bg-white/70 px-6 py-2 text-2xl font-extrabold tracking-widest uppercase opacity-80 backdrop-blur-sm"
                >{$t('course.navItem.people.certificate_drawer.status_revoked')}</span
              >
            </div>
          {:else if editorPreviewStatus === 'expired'}
            <div class="pointer-events-none absolute inset-0 grid place-items-center">
              <span
                class="rotate-[-12deg] rounded-lg border-[5px] border-amber-600 bg-white/70 px-6 py-2 text-2xl font-extrabold tracking-widest text-amber-600 opacity-80 backdrop-blur-sm"
                >{$t('course.navItem.people.certificate_drawer.status_expired')}</span
              >
            </div>
          {/if}
        </div>
      </div>
      {#if verifiable}
        <div
          class="ui:border-border ui:bg-card absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border p-1 shadow-md"
          role="group"
          aria-label={$t('certificate.editor.preview_as')}
        >
          <span class="text-muted-foreground px-2 text-xs">{$t('certificate.editor.preview_as')}</span>
          {#each ['valid', 'expired', 'revoked'] as const as status (status)}
            <button
              type="button"
              class="h-7 rounded-full px-3 text-xs {editorPreviewStatus === status
                ? 'ui:bg-primary ui:text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted'}"
              onclick={() => (editorPreviewStatus = status)}
              >{$t(`course.navItem.people.certificate_drawer.status_${status}`)}</button
            >
          {/each}
        </div>
      {/if}
    </section>
  </div>
</div>
