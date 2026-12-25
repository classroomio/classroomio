import {
  CERTIFICATE_WIDTH,
  DEFAULT_CERTIFICATE_DESIGN,
  DEFAULT_VERIFY_PLACEMENTS,
  FONTS_READY_CLASS,
  LEGACY_THEME_MAP
} from './constants';
import type {
  CertificateDesign,
  CertificatePresentation,
  CertificateRenderData,
  CertificateRenderResult,
  CertificateTemplateId,
  StoredCertificateRecord
} from './types';
import { CERTIFICATE_TEMPLATE_IDS } from './types';
import { isCertificateDocument, renderStudioCertificateDocument } from './studio';
import { renderBrutalist } from './templates/brutalist';
import { renderClassique } from './templates/classique';
import { renderMinimal } from './templates/minimal';
import { renderNoir } from './templates/noir';
import { renderPoster } from './templates/poster';
import { BASE_STYLES, EDITABLE_STYLES, FONTS_LINK_HREF, type TemplateRenderer } from './templates/shared';

const RENDERERS: Record<CertificateTemplateId, TemplateRenderer> = {
  classique: renderClassique,
  brutalist: renderBrutalist,
  noir: renderNoir,
  poster: renderPoster,
  minimal: renderMinimal
};

export function resolveTemplateId(value: string | undefined | null): CertificateTemplateId {
  if (!value) return 'classique';
  if (CERTIFICATE_TEMPLATE_IDS.includes(value as CertificateTemplateId)) {
    return value as CertificateTemplateId;
  }
  if (value in LEGACY_THEME_MAP) {
    return LEGACY_THEME_MAP[value]!;
  }

  return 'classique';
}

/**
 * Coerces a stored `course.certificate` record, resolving legacy themes and
 * missing fields into a complete `CertificateDesign` suitable for `renderCertificate`.
 */
export function resolveCertificateDesign(stored?: StoredCertificateRecord | null): CertificateDesign {
  const design = stored?.design;
  const legacyTheme = stored?.theme ?? undefined;
  const templateId = resolveTemplateId(design?.templateId ?? legacyTheme);

  const accentColor =
    design?.accentColor && /^#[0-9a-fA-F]{6}$/.test(design.accentColor)
      ? design.accentColor
      : DEFAULT_CERTIFICATE_DESIGN.accentColor;

  const storedSignatories = Array.isArray(design?.signatories) ? design.signatories : undefined;

  const signatories: CertificateDesign['signatories'] = [
    {
      name: storedSignatories?.[0]?.name ?? DEFAULT_CERTIFICATE_DESIGN.signatories[0].name,
      role: storedSignatories?.[0]?.role ?? DEFAULT_CERTIFICATE_DESIGN.signatories[0].role,
      enabled: storedSignatories?.[0]?.enabled ?? DEFAULT_CERTIFICATE_DESIGN.signatories[0].enabled,
      signatureUrl: storedSignatories?.[0]?.signatureUrl
    },
    {
      name: storedSignatories?.[1]?.name ?? DEFAULT_CERTIFICATE_DESIGN.signatories[1].name,
      role: storedSignatories?.[1]?.role ?? DEFAULT_CERTIFICATE_DESIGN.signatories[1].role,
      enabled: storedSignatories?.[1]?.enabled ?? DEFAULT_CERTIFICATE_DESIGN.signatories[1].enabled,
      signatureUrl: storedSignatories?.[1]?.signatureUrl
    }
  ];

  const storedPlacements = (design?.verifyPlacements as CertificateDesign['verifyPlacements']) ?? {};
  const defaults = DEFAULT_CERTIFICATE_DESIGN.verifyPlacements ?? DEFAULT_VERIFY_PLACEMENTS;
  const verifyPlacements: CertificateDesign['verifyPlacements'] = {
    ...defaults,
    ...storedPlacements
  } as CertificateDesign['verifyPlacements'];

  return {
    templateId,
    accentColor,
    subtitle: design?.subtitle ?? DEFAULT_CERTIFICATE_DESIGN.subtitle,
    descriptionOverride: design?.descriptionOverride,
    signatories,
    idFormat: design?.idFormat ?? DEFAULT_CERTIFICATE_DESIGN.idFormat,
    verifyPlacements
  };
}

export function resolveStoredCertificatePresentation(stored?: StoredCertificateRecord | null): CertificatePresentation {
  const presentation = stored?.presentation;
  if (presentation && typeof presentation === 'object' && 'kind' in presentation) {
    if (
      presentation.kind === 'document' &&
      'document' in presentation &&
      isCertificateDocument(presentation.document)
    ) {
      return {
        kind: 'document',
        schema: 'classroomio.certificate-document',
        document: presentation.document
      };
    }

    if (
      presentation.kind === 'preset' &&
      'presetId' in presentation &&
      CERTIFICATE_TEMPLATE_IDS.includes(presentation.presetId as CertificateTemplateId)
    ) {
      return {
        kind: 'preset',
        presetId: presentation.presetId as CertificateTemplateId,
        overrides:
          'overrides' in presentation && presentation.overrides && typeof presentation.overrides === 'object'
            ? (presentation.overrides as Partial<CertificateDesign>)
            : undefined
      };
    }
  }

  const customDocument = stored?.customDocument ?? stored?.studioDesign;
  if (isCertificateDocument(customDocument)) {
    return {
      kind: 'document',
      schema: 'classroomio.certificate-document',
      document: customDocument
    };
  }

  const design = resolveCertificateDesign(stored);
  return {
    kind: 'preset',
    presetId: design.templateId,
    overrides: design
  };
}

export function renderCertificate(design: CertificateDesign, data: CertificateRenderData): CertificateRenderResult {
  const templateId = resolveTemplateId(design.templateId);
  const renderer = RENDERERS[templateId];
  const { body, styles } = renderer({ design: { ...design, templateId }, data });

  const status = data.status ?? 'valid';
  const statusWrapperStyle =
    status === 'revoked' ? 'opacity:0.55;filter:grayscale(1);' : status === 'expired' ? 'opacity:0.8;' : '';
  const stampHtml =
    status === 'revoked'
      ? `<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-12deg);border:5px solid #dc2626;color:#dc2626;font-weight:800;letter-spacing:0.14em;font-size:32px;padding:6px 28px;border-radius:12px;background:rgba(255,255,255,0.7);text-transform:uppercase;pointer-events:none;">Revoked</div>`
      : status === 'expired'
        ? `<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-12deg);border:5px solid #d97706;color:#d97706;font-weight:800;letter-spacing:0.14em;font-size:32px;padding:6px 28px;border-radius:12px;background:rgba(255,255,255,0.7);text-transform:uppercase;pointer-events:none;">Expired</div>`
        : '';
  const wrappedBody =
    status !== 'valid' ? `<div style="position:relative;${statusWrapperStyle}">${body}${stampHtml}</div>` : body;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=${CERTIFICATE_WIDTH},initial-scale=1.0">
  <title>Certificate</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="${FONTS_LINK_HREF}">
</head>
<body>
${wrappedBody}
<script>
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function() {
      document.documentElement.classList.add('${FONTS_READY_CLASS}');
    }).catch(function() {
      document.documentElement.classList.add('${FONTS_READY_CLASS}');
    });
  } else {
    document.documentElement.classList.add('${FONTS_READY_CLASS}');
  }
</script>
</body>
</html>`;

  const fullStyles = BASE_STYLES + '\n' + styles;

  return { html, styles: fullStyles };
}

/**
 * Returns a single-document HTML string that already includes the styles inline.
 * Useful for iframe `srcdoc` and `<iframe>`-style previews where a separate
 * `addStyleTag` is not available.
 */
export function renderCertificateDocument(design: CertificateDesign, data: CertificateRenderData): string {
  const { html, styles } = renderCertificate(design, data);

  const previewStyles = styles + '\n' + EDITABLE_STYLES;

  return html.replace('</head>', `<style>${previewStyles}</style></head>`);
}

export function renderCertificatePresentation(
  presentation: CertificatePresentation | CertificateDesign | null | undefined,
  data: CertificateRenderData
): CertificateRenderResult {
  if (presentation && typeof presentation === 'object') {
    if ('kind' in presentation) {
      if (presentation.kind === 'document') {
        const rendered = renderStudioCertificateDocument(presentation.document, data);
        if (rendered) return rendered;
      } else if (presentation.kind === 'preset') {
        const base = resolveCertificateDesign({ design: { templateId: presentation.presetId } });
        const design: CertificateDesign = {
          ...base,
          ...(presentation.overrides ?? {}),
          templateId: presentation.presetId
        };
        return renderCertificate(design, data);
      }
    } else if (isCertificateDocument(presentation)) {
      const rendered = renderStudioCertificateDocument(presentation, data);
      if (rendered) return rendered;
    } else if ('templateId' in presentation) {
      return renderCertificate(presentation as CertificateDesign, data);
    }
  }

  return renderCertificate(resolveCertificateDesign(null), data);
}

export function renderCertificatePresentationDocument(
  presentation: CertificatePresentation | CertificateDesign | null | undefined,
  data: CertificateRenderData
): string {
  if (presentation && typeof presentation === 'object') {
    if ('kind' in presentation && presentation.kind === 'preset') {
      const base = resolveCertificateDesign({ design: { templateId: presentation.presetId } });
      const design: CertificateDesign = {
        ...base,
        ...(presentation.overrides ?? {}),
        templateId: presentation.presetId
      };
      return renderCertificateDocument(design, data);
    }

    if (!('kind' in presentation) && !isCertificateDocument(presentation) && 'templateId' in presentation) {
      return renderCertificateDocument(presentation as CertificateDesign, data);
    }

    const { html, styles } = renderCertificatePresentation(presentation, data);
    if (html.trimStart().startsWith('<!DOCTYPE html')) {
      return html.replace('</head>', `<style>${styles}\n${EDITABLE_STYLES}</style></head>`);
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=${CERTIFICATE_WIDTH},initial-scale=1.0">
  <title>Certificate</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="${FONTS_LINK_HREF}">
  <style>${styles}</style>
</head>
<body>
${html}
<script>
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function() {
      document.documentElement.classList.add('${FONTS_READY_CLASS}');
    }).catch(function() {
      document.documentElement.classList.add('${FONTS_READY_CLASS}');
    });
  } else {
    document.documentElement.classList.add('${FONTS_READY_CLASS}');
  }
</script>
</body>
</html>`;
  }

  return renderCertificateDocument(resolveCertificateDesign(null), data);
}
