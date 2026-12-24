import { describe, expect, it } from 'vitest';
import { ZCreateKbPageFromBuiltInTemplate, ZCreateKbPageFromTemplate } from '../src/validation/kb/kb';

const organizationId = '11111111-1111-4111-8111-111111111111';
const pageId = '22222222-2222-4222-8222-222222222222';
const spaceId = '33333333-3333-4333-8333-333333333333';

describe('kb template destinations', () => {
  it('accepts an open page or a space, and neither', () => {
    expect(
      ZCreateKbPageFromBuiltInTemplate.safeParse({ organizationId, templateId: 'blank_course', targetKbPageId: pageId })
        .success
    ).toBe(true);
    expect(ZCreateKbPageFromTemplate.safeParse({ organizationId, templateKbPageId: pageId, spaceId }).success).toBe(
      true
    );
    expect(ZCreateKbPageFromTemplate.safeParse({ organizationId, templateKbPageId: pageId }).success).toBe(true);
  });

  it('rejects an open page and a space together', () => {
    expect(
      ZCreateKbPageFromBuiltInTemplate.safeParse({
        organizationId,
        templateId: 'blank_course',
        targetKbPageId: pageId,
        spaceId
      }).success
    ).toBe(false);
  });
});
