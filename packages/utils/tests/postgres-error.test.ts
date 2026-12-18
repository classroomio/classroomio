import { describe, expect, it } from 'vitest';

import { isInvalidTextRepresentation } from '../src/errors';

describe('isInvalidTextRepresentation', () => {
  it('detects 22P02 on the error itself', () => {
    expect(isInvalidTextRepresentation({ code: '22P02' })).toBe(true);
  });

  it('detects 22P02 wrapped as a cause by the query layer', () => {
    expect(isInvalidTextRepresentation({ message: 'Failed query', cause: { code: '22P02' } })).toBe(true);
  });

  it('ignores other postgres codes and non-postgres errors', () => {
    expect(isInvalidTextRepresentation({ cause: { code: '23505' } })).toBe(false);
    expect(isInvalidTextRepresentation(new Error('boom'))).toBe(false);
    expect(isInvalidTextRepresentation(null)).toBe(false);
  });
});
