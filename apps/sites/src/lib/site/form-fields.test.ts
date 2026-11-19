import { describe, expect, it } from 'vitest';

import { toFormSubmission } from './form-fields';

describe('toFormSubmission', () => {
  it('collects text fields and maps a checked checkbox to true', () => {
    const formData = new FormData();

    formData.set('email', 'ada@example.com');
    formData.set('consent', 'on');

    expect(toFormSubmission(formData)).toEqual({ fields: { email: 'ada@example.com', consent: true } });
  });

  it('keeps the honeypot out of the fields', () => {
    const formData = new FormData();

    formData.set('email', 'bot@example.com');
    formData.set('cio_website', 'https://spam.example');

    expect(toFormSubmission(formData)).toEqual({
      fields: { email: 'bot@example.com' },
      cio_website: 'https://spam.example'
    });
  });
});
