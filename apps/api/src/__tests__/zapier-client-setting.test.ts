import { describe, expect, it } from 'vitest';

import { withZapierClientSetting } from '@cio/db/utils/zapier-client-setting';

const DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/classroomio';

describe('withZapierClientSetting', () => {
  it('returns the URL unchanged when no client id is configured', () => {
    expect(withZapierClientSetting(DATABASE_URL, undefined)).toBe(DATABASE_URL);
    expect(withZapierClientSetting(DATABASE_URL, '')).toBe(DATABASE_URL);
    expect(withZapierClientSetting(DATABASE_URL, '   ')).toBe(DATABASE_URL);
  });

  it('passes the client id as the app.zapier_oauth_client_id startup setting', () => {
    const url = new URL(withZapierClientSetting(DATABASE_URL, ' zapier-client '));

    expect(url.searchParams.get('options')).toBe('-c app.zapier_oauth_client_id=zapier-client');
  });

  it('appends to existing startup options instead of replacing them', () => {
    const urlWithOptions = `${DATABASE_URL}?options=${encodeURIComponent('-c statement_timeout=5000')}`;
    const url = new URL(withZapierClientSetting(urlWithOptions, 'zapier-client'));

    expect(url.searchParams.get('options')).toBe(
      '-c statement_timeout=5000 -c app.zapier_oauth_client_id=zapier-client'
    );
  });

  it('throws when the client id contains whitespace', () => {
    expect(() => withZapierClientSetting(DATABASE_URL, 'zapier client')).toThrow(
      'ZAPIER_OAUTH_CLIENT_ID must not contain whitespace to pass it to the migration'
    );
  });
});
