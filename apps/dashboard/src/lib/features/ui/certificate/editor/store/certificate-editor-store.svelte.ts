import {
  CERTIFICATE_TEMPLATE_IDS,
  DEFAULT_CERTIFICATE_DESIGN,
  DEFAULT_VERIFY_PLACEMENTS,
  resolveStoredCertificatePresentation,
  type CertificateDesign,
  type CertificateDocument,
  type CertificatePluginSource,
  type CertificatePresentation,
  type CertificateTemplateId,
  type StoredCertificateRecord,
  type VerifyAnchor,
  type VerifyPlacements
} from '@cio/certificates';
import { snackbar } from '$features/ui/snackbar/store';
import { t } from '$lib/utils/functions/translations';

export type CertificateEditorPanel = 'templates' | 'content' | 'colors' | 'export';

export interface CertificateEditorDraft {
  templateId: CertificateTemplateId;
  accentColor: string;
  subtitle: string;
  descriptionOverride: string;
  idFormat: string;
  signatories: [
    { name: string; role: string; enabled: boolean; signatureUrl: string },
    { name: string; role: string; enabled: boolean; signatureUrl: string }
  ];
  verifyPlacements: VerifyPlacements;
}

function toDraftSignatory(
  signatory: CertificateDesign['signatories'][number] | undefined,
  fallback: CertificateDesign['signatories'][number]
) {
  return {
    name: signatory?.name ?? fallback.name,
    role: signatory?.role ?? fallback.role,
    enabled: signatory?.enabled ?? fallback.enabled ?? true,
    signatureUrl: signatory?.signatureUrl ?? ''
  };
}

function isPersistableSignatureUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;

  return !trimmed.startsWith('blob:') && !trimmed.startsWith('data:');
}

function fromDraftSignatory(signatory: CertificateEditorDraft['signatories'][number]) {
  const signatureUrl = signatory.signatureUrl.trim();

  return {
    name: signatory.name,
    role: signatory.role,
    enabled: signatory.enabled,
    signatureUrl: isPersistableSignatureUrl(signatureUrl) ? signatureUrl : undefined
  };
}

export function toDraft(design: CertificateDesign): CertificateEditorDraft {
  return {
    templateId: design.templateId,
    accentColor: design.accentColor,
    subtitle: design.subtitle ?? '',
    descriptionOverride: design.descriptionOverride ?? '',
    idFormat: design.idFormat ?? '',
    signatories: [
      toDraftSignatory(design.signatories?.[0], DEFAULT_CERTIFICATE_DESIGN.signatories[0]),
      toDraftSignatory(design.signatories?.[1], DEFAULT_CERTIFICATE_DESIGN.signatories[1])
    ],
    verifyPlacements: {
      ...DEFAULT_VERIFY_PLACEMENTS,
      ...((design.verifyPlacements as VerifyPlacements | undefined) ?? {})
    }
  };
}

export function fromDraft(draft: CertificateEditorDraft): CertificateDesign {
  return {
    templateId: draft.templateId,
    accentColor: draft.accentColor,
    subtitle: draft.subtitle.trim() || undefined,
    descriptionOverride: draft.descriptionOverride.trim() || undefined,
    idFormat: draft.idFormat.trim() || undefined,
    signatories: [fromDraftSignatory(draft.signatories[0]), fromDraftSignatory(draft.signatories[1])],
    verifyPlacements: draft.verifyPlacements
  };
}

export class ParameterizedCertificateEditorStore {
  activePanel = $state<CertificateEditorPanel>('templates');
  draft = $state<CertificateEditorDraft>(toDraft(DEFAULT_CERTIFICATE_DESIGN));
  initial = $state<CertificateEditorDraft>(toDraft(DEFAULT_CERTIFICATE_DESIGN));
  customDocument = $state<CertificateDocument | null>(null);
  customDocumentSource = $state<CertificatePluginSource | null>(null);
  #initialCustomDocument: CertificateDocument | null = null;
  #initialCustomDocumentSource: CertificatePluginSource | null = null;
  presentationMode = $state<'preset' | 'document'>('preset');
  #initialPresentationMode: 'preset' | 'document' = 'preset';
  isSaving = $state(false);
  private signatureUploadCount = $state(0);

  readonly isSignatureUploading = $derived(this.signatureUploadCount > 0);

  private saveFn?: (design: CertificateDesign, presentation?: CertificatePresentation) => Promise<boolean>;

  readonly isDirty = $derived(
    this.presentationMode !== this.#initialPresentationMode ||
      JSON.stringify(this.customDocument) !== JSON.stringify(this.#initialCustomDocument) ||
      JSON.stringify(this.customDocumentSource) !== JSON.stringify(this.#initialCustomDocumentSource) ||
      JSON.stringify(this.draft) !== JSON.stringify(this.initial)
  );

  init(
    design: CertificateDesign,
    saveFn?: (design: CertificateDesign, presentation?: CertificatePresentation) => Promise<boolean>,
    storedCertificate?: StoredCertificateRecord | null
  ) {
    this.initial = toDraft(design);
    this.draft = toDraft(design);
    if (saveFn) {
      this.saveFn = saveFn;
    }

    const presentation = storedCertificate ? resolveStoredCertificatePresentation(storedCertificate) : null;
    if (presentation?.kind === 'document') {
      this.customDocument = presentation.document;
      this.customDocumentSource = presentation.source ?? null;
      this.#initialCustomDocument = presentation.document;
      this.#initialCustomDocumentSource = presentation.source ?? null;
      this.presentationMode = 'document';
      this.#initialPresentationMode = 'document';
      this.activePanel = 'templates';
    } else {
      this.customDocument = null;
      this.customDocumentSource = null;
      this.#initialCustomDocument = null;
      this.#initialCustomDocumentSource = null;
      this.presentationMode = 'preset';
      this.#initialPresentationMode = 'preset';
    }
  }

  reset() {
    this.draft = toDraft(fromDraft(this.initial));
    this.customDocument = this.#initialCustomDocument;
    this.customDocumentSource = this.#initialCustomDocumentSource;
    this.presentationMode = this.#initialPresentationMode;
  }

  setTemplate(templateId: CertificateTemplateId) {
    this.presentationMode = 'preset';
    this.customDocument = null;
    this.customDocumentSource = null;
    this.draft.templateId = templateId;
  }

  setCustomDocument(doc: CertificateDocument, source?: CertificatePluginSource) {
    this.customDocument = doc;
    this.customDocumentSource = source ?? null;
    this.presentationMode = 'document';
    this.activePanel = 'templates';
    if (doc.templateId && CERTIFICATE_TEMPLATE_IDS.includes(doc.templateId as CertificateTemplateId)) {
      this.draft.templateId = doc.templateId as CertificateTemplateId;
    }
  }

  setAccent(color: string) {
    this.draft.accentColor = color;
  }

  beginSignatureUpload() {
    this.signatureUploadCount += 1;
  }

  endSignatureUpload() {
    if (this.signatureUploadCount > 0) {
      this.signatureUploadCount -= 1;
    }
  }

  setVerifyPlacement(templateId: CertificateTemplateId, anchor: VerifyAnchor) {
    this.draft = {
      ...this.draft,
      verifyPlacements: {
        ...this.draft.verifyPlacements,
        [templateId]: { anchor }
      }
    };
  }

  setSignatorySignatureUrl(index: 0 | 1, signatureUrl: string) {
    const signatory = this.draft.signatories?.[index] ?? {
      name: DEFAULT_CERTIFICATE_DESIGN.signatories[index].name,
      role: DEFAULT_CERTIFICATE_DESIGN.signatories[index].role,
      enabled: DEFAULT_CERTIFICATE_DESIGN.signatories[index].enabled ?? true,
      signatureUrl: ''
    };
    const nextSignatories = [...(this.draft.signatories ?? [])] as CertificateEditorDraft['signatories'];
    nextSignatories[index] = { ...signatory, signatureUrl };

    this.draft = {
      ...this.draft,
      signatories: nextSignatories
    };
  }

  toDesign(): CertificateDesign {
    return fromDraft(this.draft);
  }

  toPresentation(): CertificatePresentation {
    if (this.presentationMode === 'document' && this.customDocument) {
      return {
        kind: 'document',
        schema: 'classroomio.certificate-document',
        source: this.customDocumentSource ?? undefined,
        document: this.customDocument
      };
    }

    return {
      kind: 'preset',
      presetId: this.draft.templateId,
      overrides: fromDraft(this.draft)
    };
  }

  async save(): Promise<boolean> {
    if (!this.saveFn) return false;

    if (this.isSignatureUploading) {
      snackbar.error(t.get('certificate.editor.signature_upload_in_progress'));
      return false;
    }

    this.isSaving = true;
    try {
      const presentation = this.toPresentation();
      const design = fromDraft(this.draft);
      const success = await this.saveFn(design, presentation);
      if (success) {
        this.initial = toDraft(design);
        this.#initialCustomDocument = this.customDocument;
        this.#initialCustomDocumentSource = this.customDocumentSource;
        this.#initialPresentationMode = this.presentationMode;
        snackbar.success(t.get('certificate.editor.saved'));
        return true;
      }
      return false;
    } catch (err) {
      console.error('Failed to save certificate design:', err);
      snackbar.error(t.get('certificate.editor.save_failed'));
      return false;
    } finally {
      this.isSaving = false;
    }
  }
}
