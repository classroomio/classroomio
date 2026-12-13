const SENSITIVE_KEY_PATTERN = /(token|secret|password|authorization|api[_-]?key|cookie)/i;

/**
 * Masks bearer tokens and sensitive-looking JSON values so response bodies are safe to store and display.
 */
export function redactSensitiveText(text: string): string {
  return text
    .replace(/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]')
    .replace(/("([^"\\]*)"\s*:\s*)"((?:[^"\\]|\\.)*)"/g, (match, prefix: string, key: string) =>
      SENSITIVE_KEY_PATTERN.test(key) ? `${prefix}"[redacted]"` : match
    );
}

export function truncateText(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

/**
 * Removes a signing secret from stored text, including its JSON-escaped forms, for receivers that echo it back.
 */
export function redactSigningSecret(text: string, secret: string | null): string {
  if (!secret) return text;

  const jsonEscaped = JSON.stringify(secret).slice(1, -1);
  const variants = [...new Set([jsonEscaped.replaceAll('/', '\\/'), jsonEscaped, secret])];

  return variants.reduce((masked, variant) => masked.split(variant).join('[redacted]'), text);
}

export function redactSensitiveHeaders(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name, SENSITIVE_KEY_PATTERN.test(name) ? '[redacted]' : value])
  );
}
