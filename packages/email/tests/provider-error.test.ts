import { describe, expect, it } from 'vitest';

import { describeProviderError } from '../src/utils/functions/provider-error';

describe('describeProviderError', () => {
  it('reads the message of an Error', () => {
    expect(describeProviderError(new Error('boom'))).toBe('boom');
  });

  it('reads a string rejection such as ZeptoMail validation text', () => {
    expect(describeProviderError('Subject cannot be empty.')).toBe('Subject cannot be empty.');
  });

  it('reads the ZeptoMail JSON rejection, which is not an Error instance', () => {
    const rejection = {
      error: {
        code: 'TM_3201',
        message: 'Bad Request',
        request_id: 'abc123',
        details: [{ code: 'GE_102', message: 'Invalid email address', target: 'to' }]
      }
    };

    const message = describeProviderError(rejection);

    expect(message).toContain('TM_3201');
    expect(message).toContain('to: Invalid email address');
    expect(message).toContain('request_id=abc123');
    expect(message).not.toBe('Unknown error occurred');
  });

  it('serializes an unrecognised object instead of hiding it', () => {
    expect(describeProviderError({ status: 429 })).toContain('"status":429');
  });

  it('falls back only when there is nothing to report', () => {
    expect(describeProviderError(undefined)).toBe('Unknown error occurred');
    expect(describeProviderError({})).toBe('Unknown error occurred');
  });
});
