import { describe, expect, it } from 'vitest';
import { EMAIL_LOCALES, EMAIL_RTL_LOCALES } from '@cio/utils/email';

import { getDefaultTemplate } from '../src/templates/default';

describe('getDefaultTemplate direction', () => {
  it.each(EMAIL_LOCALES)('sets the document direction for %s', (locale) => {
    const html = getDefaultTemplate('<p>Hi</p>', undefined, locale);
    const expectedTag = EMAIL_RTL_LOCALES.includes(locale)
      ? `<html lang="${locale}" dir="rtl">`
      : `<html lang="${locale}">`;

    expect(html).toContain(expectedTag);
  });

  it('is right-to-left for Arabic and Persian only', () => {
    expect([...EMAIL_RTL_LOCALES]).toEqual(['ar', 'fa']);
  });

  it('leaves the markup unchanged without a locale', () => {
    expect(getDefaultTemplate('<p>Hi</p>')).toContain('<html lang="en">');
  });
});
