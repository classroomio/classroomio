const FIRST_PARTY_PLUGIN_ID_PREFIX = 'com.classroomio.';

export function isVerifiedFirstPartyPluginId(pluginId?: string | null): boolean {
  return Boolean(pluginId && pluginId.startsWith(FIRST_PARTY_PLUGIN_ID_PREFIX));
}

function fnv1a32Hex(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  return hash.toString(16).padStart(8, '0');
}

/** Returns a deterministic RFC-1123 subdomain label <= 63 chars for isolating per-plugin asset origins. */
export function getPluginSubdomainLabel(pluginId: string): string {
  const hashSuffix = `${fnv1a32Hex(pluginId, 0x811c9dc5)}${fnv1a32Hex(pluginId, 0x9e3779b1)}`;
  const normalizedPrefix = pluginId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 62 - hashSuffix.length)
    .replace(/-+$/g, '');

  return `${normalizedPrefix || 'plugin'}-${hashSuffix}`;
}

export function isSubdomainIsolatableHost(hostname: string): boolean {
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return false;
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':')) {
    return false;
  }

  return hostname.includes('.');
}

export function isIsolatedPluginSubdomainOrigin(
  frameOrigin: string,
  baseAssetOrigin: string,
  pluginId?: string | null
): boolean {
  if (!pluginId) return false;

  try {
    const frameUrl = new URL(frameOrigin);
    const baseUrl = new URL(baseAssetOrigin);
    if (frameUrl.protocol !== 'https:' && frameUrl.protocol !== 'http:') return false;
    if (frameUrl.protocol !== baseUrl.protocol || frameUrl.port !== baseUrl.port) return false;
    if (!isSubdomainIsolatableHost(baseUrl.hostname)) return false;

    const expectedHostname = `${getPluginSubdomainLabel(pluginId)}.${baseUrl.hostname.toLowerCase()}`;

    return frameUrl.hostname.toLowerCase() === expectedHostname;
  } catch {
    return false;
  }
}
