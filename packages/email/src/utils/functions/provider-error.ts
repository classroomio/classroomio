interface ZeptoMailErrorBody {
  code?: string;
  message?: string;
  request_id?: string;
  details?: Array<{ code?: string; message?: string; target?: string }>;
}

/**
 * Turns whatever an email provider SDK rejected with (an `Error`, a string, or the
 * ZeptoMail `{ error: { code, message, details, request_id } }` object) into one
 * readable message. Never returns the bare "Unknown error occurred" for a non-empty rejection.
 */
export function describeProviderError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string' && error.trim()) return error;

  const body = (error as { error?: ZeptoMailErrorBody } | null | undefined)?.error;
  if (body && typeof body === 'object') {
    const detail = body.details?.[0];
    const parts = [
      body.code,
      body.message,
      detail?.message && detail.target ? `${detail.target}: ${detail.message}` : detail?.message,
      body.request_id ? `request_id=${body.request_id}` : undefined
    ].filter(Boolean);

    if (parts.length) return `ZeptoMail: ${parts.join(' - ')}`;
  }

  try {
    const serialized = JSON.stringify(error);
    if (serialized && serialized !== '{}') return `Email provider rejected: ${serialized}`;
  } catch {
    return 'Email provider rejected with an unserializable value';
  }

  return 'Unknown error occurred';
}
