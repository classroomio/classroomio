import { describe, expect, it, vi } from 'vitest';

vi.mock('@api/utils/cloudflare', () => ({
  getCloudflarePdfBuffer: vi.fn(),
  getCloudflarePngBuffer: vi.fn()
}));

vi.mock('@cio/db/queries/auth/profile', () => ({
  getProfileById: vi.fn()
}));

import { CERTIFICATE_ISSUED_SEQ_LENGTH, CERTIFICATE_PREVIEW_SEQ } from '@cio/utils/functions';
import { buildCertificateRenderInput, resolveCertificateDesign } from '@api/utils/certificate';

const design = resolveCertificateDesign({ idFormat: 'N° {seq}' });
const baseFields = {
  recipientName: 'Eleanor Vance',
  courseName: 'Path',
  courseDescription: '',
  orgName: 'Org',
  issuedAt: '2026-11-11T12:00:00.000Z'
};

describe('buildCertificateRenderInput certificate id', () => {
  it('previews a learning path with the full-length sample', () => {
    const { data } = buildCertificateRenderInput(design, {
      ...baseFields,
      idSeqLength: CERTIFICATE_ISSUED_SEQ_LENGTH
    });

    expect(data.certificateId).toBe(`N° ${CERTIFICATE_PREVIEW_SEQ}`);
    expect(data.certificateId.replace('N° ', '')).toHaveLength(CERTIFICATE_ISSUED_SEQ_LENGTH);
  });

  it('keeps the short fallback sequence for a course preview', () => {
    const { data } = buildCertificateRenderInput(design, baseFields);

    expect(data.certificateId.replace('N° ', '')).toHaveLength(4);
  });

  it('never overrides an issued certificate id', () => {
    const { data } = buildCertificateRenderInput(design, {
      ...baseFields,
      certificateId: 'N° ISSUED',
      idSeqLength: CERTIFICATE_ISSUED_SEQ_LENGTH
    });

    expect(data.certificateId).toBe('N° ISSUED');
  });
});
