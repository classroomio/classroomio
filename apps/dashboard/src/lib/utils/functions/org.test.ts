import { describe, expect, it } from 'vitest';
import { generateSitename } from './org';

describe('generateSitename', () => {
  it('keeps valid suggestions unchanged', () => {
    expect(generateSitename('Northbeam Academy')).toBe('northbeam-academy');
  });

  it('lengthens a name that normalizes below five characters', () => {
    expect(generateSitename('A & BC')).toBe('a-bc-academy');
  });

  it('lengthens very short names', () => {
    expect(generateSitename('AB')).toBe('ab-academy');
  });

  it('suggests a valid name when nothing usable remains', () => {
    expect(generateSitename('!!!')).toBe('academy-academy');
  });

  it('suggests past a reserved name', () => {
    expect(generateSitename('Academy')).toBe('academy-academy');
    expect(generateSitename('Admin')).toBe('admin-academy');
  });
});
