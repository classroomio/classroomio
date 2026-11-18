import { describe, expect, it } from 'vitest';

import { ZSiteLink } from '../src/validation/site';

describe('ZSiteLink', () => {
  const valid = [
    { kind: 'page', value: '' },
    { kind: 'page', value: 'bootcamps/business-analysis-bootcamp' },
    { kind: 'course', value: 'intro-to-data-1700000000' },
    { kind: 'post', value: 'how-to-learn' },
    { kind: 'url', value: 'https://example.com/path?q=1' },
    { kind: 'anchor', value: 'pricing' },
    { kind: 'email', value: 'hello@example.com' },
    { kind: 'tel', value: '+44 20 7946 0958' }
  ];

  const invalid = [
    { kind: 'url', value: 'javascript:alert(1)' },
    { kind: 'url', value: 'data:text/html,<script>alert(1)</script>' },
    { kind: 'url', value: '/relative' },
    { kind: 'url', value: 'mailto:a@b.co' },
    { kind: 'page', value: '/leading-slash' },
    { kind: 'page', value: 'Upper/Case' },
    { kind: 'course', value: 'Not A Slug' },
    { kind: 'anchor', value: '#pricing' },
    { kind: 'email', value: 'not-an-email' },
    { kind: 'tel', value: 'call me' },
    { kind: 'path', value: 'x' }
  ];

  it.each(valid)('accepts $kind: $value', (link) => {
    expect(ZSiteLink.safeParse(link).success).toBe(true);
  });

  it.each(invalid)('rejects $kind: $value', (link) => {
    expect(ZSiteLink.safeParse(link).success).toBe(false);
  });
});
