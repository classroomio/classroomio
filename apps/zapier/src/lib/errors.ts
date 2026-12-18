/** The message of a thrown value. Zapier wraps its own errors' messages in JSON, so that is unwrapped first. */
export function readErrorReason(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);

  try {
    const parsed = JSON.parse(message) as { message?: unknown };

    return typeof parsed.message === 'string' ? parsed.message : message;
  } catch {
    return message;
  }
}
