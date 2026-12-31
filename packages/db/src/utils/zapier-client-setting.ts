/**
 * Adds the `app.zapier_oauth_client_id` startup setting to a Postgres URL so
 * migrations can select the Zapier OAuth client. Returns the URL unchanged
 * when no client id is configured. Throws when the id contains whitespace.
 */
export function withZapierClientSetting(databaseUrl: string, zapierOAuthClientId: string | undefined): string {
  const clientId = zapierOAuthClientId?.trim();
  if (!clientId) return databaseUrl;

  if (/\s/.test(clientId)) {
    throw new Error('ZAPIER_OAUTH_CLIENT_ID must not contain whitespace to pass it to the migration');
  }

  const parsedUrl = new URL(databaseUrl);
  const zapierClientSetting = `-c app.zapier_oauth_client_id=${clientId}`;
  const existingOptions = parsedUrl.searchParams.get('options');
  const options = existingOptions ? `${existingOptions} ${zapierClientSetting}` : zapierClientSetting;
  parsedUrl.searchParams.set('options', options);

  return parsedUrl.toString();
}
