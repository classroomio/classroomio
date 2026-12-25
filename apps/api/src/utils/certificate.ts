import {
  CERTIFICATE_PDF_PAGE_OPTIONS,
  CERTIFICATE_VIEWPORT,
  getCertificateDocumentIdFormat,
  getStudioCertificateIdFormat,
  renderCertificate,
  renderCertificatePresentation,
  renderStudioCertificate,
  resolveCertificateDesign,
  resolveStoredCertificatePresentation,
  type CertificateDesign,
  type CertificatePresentation,
  type CertificateRenderData
} from '@cio/certificates';

import { getCloudflarePdfBuffer, getCloudflarePngBuffer } from '@api/utils/cloudflare';
import {
  CERTIFICATE_PREVIEW_SEQ,
  fallbackSequence,
  formatCertificateId,
  slugifyForFilename
} from '@cio/utils/functions';
import { getProfileById } from '@cio/db/queries/auth/profile';

export {
  getCertificateDocumentIdFormat,
  getStudioCertificateIdFormat,
  resolveCertificateDesign,
  resolveStoredCertificatePresentation,
  slugifyForFilename
};

export interface CertificateRenderInput {
  design: CertificateDesign;
  presentation?: CertificatePresentation | null;
  studioDesign?: Record<string, unknown> | null;
  data: CertificateRenderData;
}

export interface CertificateRenderFields {
  recipientName: string;
  courseName: string;
  courseDescription: string;
  orgName: string;
  orgLogoUrl?: string;
  certificateId?: string;
  studentId?: string;
  issuedAt?: string;
  idSeqLength?: number;
}

/**
 * Shared tail of the course + learning-path certificate render assemblers:
 * formats the issue date, picks the certificate id (`studentId` or a
 * preview fallback sequence) and packs the render input. Callers only
 * resolve the entity-specific fields (design, names, org).
 */
export function buildCertificateRenderInput(
  design: CertificateDesign,
  fields: CertificateRenderFields
): CertificateRenderInput {
  const issuedAtDate = new Date(fields.issuedAt ?? new Date().toISOString());
  const date = Number.isNaN(issuedAtDate.getTime())
    ? new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: '2-digit' })
    : issuedAtDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: '2-digit' });

  const previewSequence = fields.idSeqLength ? CERTIFICATE_PREVIEW_SEQ : fallbackSequence(issuedAtDate);
  const certificateId = fields.certificateId
    ? fields.certificateId
    : formatCertificateId(design.idFormat, fields.studentId ?? previewSequence, issuedAtDate, fields.idSeqLength);

  return {
    design,
    data: {
      recipientName: fields.recipientName,
      courseName: fields.courseName,
      courseDescription: fields.courseDescription,
      orgName: fields.orgName,
      orgLogoUrl: fields.orgLogoUrl,
      date,
      certificateId
    }
  };
}

/**
 * Resolves the certificate recipient name from the caller's profile.
 * Profile-only by design: student download flows must never render a
 * client-supplied name. Owner-preview flows that allow a sample-name
 * override apply it themselves (they are permission-gated).
 */
export async function resolveCertificateRecipientName(userId: string): Promise<string> {
  const profile = await getProfileById(userId);

  return profile?.fullname || 'Preview Recipient';
}

export async function generateCertificatePdf(input: CertificateRenderInput) {
  const rendered = input.presentation
    ? renderCertificatePresentation(input.presentation, input.data)
    : ((input.studioDesign ? renderStudioCertificate(input.studioDesign, input.data) : null) ??
      renderCertificate(input.design, input.data));
  const { html, styles } = rendered;

  return getCloudflarePdfBuffer(html, styles, CERTIFICATE_VIEWPORT, CERTIFICATE_PDF_PAGE_OPTIONS);
}

export async function generateCertificatePng(input: CertificateRenderInput) {
  const rendered = input.presentation
    ? renderCertificatePresentation(input.presentation, input.data)
    : ((input.studioDesign ? renderStudioCertificate(input.studioDesign, input.data) : null) ??
      renderCertificate(input.design, input.data));
  const { html, styles } = rendered;

  return getCloudflarePngBuffer(html, styles, { ...CERTIFICATE_VIEWPORT, deviceScaleFactor: 2 });
}

/**
 * Streams a certificate buffer (PDF/PNG) with consistent headers.
 * Dedupes the 4x copy-paste across course + learning-path download routes.
 */
export function sendCertificateFile(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  c: any,
  buffer: Uint8Array,
  courseName: string,
  kind: 'pdf' | 'png'
): Response {
  const mime = kind === 'pdf' ? 'application/pdf' : 'image/png';
  const ext = kind;

  c.header('Content-Type', mime);
  c.header('Content-Disposition', `attachment; filename="certificate-${slugifyForFilename(courseName)}.${ext}"`);

  return c.body(
    new ReadableStream({
      start(controller) {
        controller.enqueue(buffer);
        controller.close();
      }
    })
  );
}
