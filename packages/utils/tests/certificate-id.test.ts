import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  CERTIFICATE_ISSUED_SEQ_LENGTH,
  CERTIFICATE_PREVIEW_SEQ,
  CERTIFICATE_SEQ_TAIL_LENGTH,
  DEFAULT_CERTIFICATE_ID_FORMAT,
  formatCertificateId
} from '../src/functions/certificate-id';

describe('certificate id preview', () => {
  const issuedAt = new Date('2026-11-11T12:00:00.000Z');

  it('renders a course preview at the course tail length', () => {
    const rendered = formatCertificateId(DEFAULT_CERTIFICATE_ID_FORMAT, CERTIFICATE_PREVIEW_SEQ, issuedAt);

    expect(rendered).toBe(`N° ${CERTIFICATE_PREVIEW_SEQ.slice(-CERTIFICATE_SEQ_TAIL_LENGTH)}`);
  });

  it('renders a learning-path preview at the issued length', () => {
    const rendered = formatCertificateId(
      DEFAULT_CERTIFICATE_ID_FORMAT,
      CERTIFICATE_PREVIEW_SEQ,
      issuedAt,
      CERTIFICATE_ISSUED_SEQ_LENGTH
    );

    expect(rendered).toBe(`N° ${CERTIFICATE_PREVIEW_SEQ}`);
    expect(rendered.replace('N° ', '')).toHaveLength(CERTIFICATE_ISSUED_SEQ_LENGTH);
  });

  it('keeps the preview sequence as long as an issued path sequence', () => {
    expect(CERTIFICATE_PREVIEW_SEQ).toHaveLength(CERTIFICATE_ISSUED_SEQ_LENGTH);
  });

  it('words the course hint as the last characters and the path hint as the whole code', () => {
    const translations = readFileSync(
      new URL('../../../apps/dashboard/src/lib/utils/translations/en.json', import.meta.url),
      'utf8'
    );
    const editor = JSON.parse(translations).certificate.editor;

    expect(editor.id_format_hint).toContain('last {count} characters');
    expect(editor.id_format_hint_full).toContain('{count} characters');
    expect(editor.id_format_hint_full).not.toContain('last');
    expect(editor.id_format_hint).not.toMatch(/four/i);
  });
});
