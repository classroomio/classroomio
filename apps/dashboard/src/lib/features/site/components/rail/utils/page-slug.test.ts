import { describe, expect, it } from 'vitest';
import { deriveSlugFromTitle, formatPagePath, normalizeSlugInput, validatePageSlug } from './page-slug';

describe('deriveSlugFromTitle', () => {
  it('lowercases and joins words with single dashes', () => {
    expect(deriveSlugFromTitle('Business Analysis Bootcamp')).toBe('business-analysis-bootcamp');
  });

  it('strips accents and punctuation', () => {
    expect(deriveSlugFromTitle('  Café & Crème -- Menu! ')).toBe('cafe-creme-menu');
  });

  it('returns an empty string when nothing usable is left', () => {
    expect(deriveSlugFromTitle('!!! ???')).toBe('');
  });

  it('caps the length without leaving a trailing dash', () => {
    const slug = deriveSlugFromTitle(`${'a'.repeat(79)} bcd`);

    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith('-')).toBe(false);
  });
});

describe('normalizeSlugInput', () => {
  it('removes spaces and a leading slash and lowercases', () => {
    expect(normalizeSlugInput('  /About-Us ')).toBe('about-us');
  });
});

describe('validatePageSlug', () => {
  it('requires a value', () => {
    expect(validatePageSlug('', [])).toBe('required');
  });

  it('rejects characters outside the slug alphabet', () => {
    expect(validatePageSlug('about us', [])).toBe('invalid');
    expect(validatePageSlug('about/', [])).toBe('invalid');
  });

  it('rejects reserved first segments', () => {
    expect(validatePageSlug('login', [])).toBe('reserved');
    expect(validatePageSlug('login/help', [])).toBe('reserved');
  });

  it('rejects a slug another page already uses', () => {
    expect(validatePageSlug('about', ['about'])).toBe('duplicate');
  });

  it('accepts nested paths', () => {
    expect(validatePageSlug('bootcamps/business-analysis', ['about'])).toBeNull();
  });
});

describe('formatPagePath', () => {
  it('prefixes a slash', () => {
    expect(formatPagePath('about')).toBe('/about');
  });
});
