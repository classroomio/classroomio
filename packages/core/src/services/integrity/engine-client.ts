import {
  ZIntegrityEngineCheckAccepted,
  ZIntegrityEngineClusterResponse,
  type TIntegrityEngineCheckAccepted,
  type TIntegrityEngineCheckRequest,
  type TIntegrityEngineClusterRequest,
  type TIntegrityEngineClusterResponse
} from '@cio/utils/validation/integrity';

const REQUEST_TIMEOUT_MS = 15_000;
const CALLBACK_PATH = '/internal/integrity/checks/result';

export class IntegrityEngineError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly retryable: boolean
  ) {
    super(message);
    this.name = 'IntegrityEngineError';
  }
}

type TEngineConfig = { url: string; key: string };

function readEngineConfig(): TEngineConfig | null {
  const url = process.env.INTEGRITY_ENGINE_URL?.trim();
  const key = process.env.INTEGRITY_ENGINE_KEY?.trim();
  if (!url || !key) return null;

  return { url: url.replace(/\/+$/, ''), key };
}

/**
 * True when this instance can reach an integrity engine: the engine URL and key and the callback secret
 * are all set.
 */
export function isIntegrityEngineConfigured(): boolean {
  return readEngineConfig() !== null && Boolean(process.env.INTEGRITY_CALLBACK_SECRET);
}

/**
 * The URL the engine posts results to, on the API origin in `INTEGRITY_CALLBACK_API_URL`. Null when it is
 * not set: `PUBLIC_SERVER_URL` is often the dashboard, which does not forward the callback route.
 */
export function getIntegrityCallbackUrl(): string | null {
  const origin = (process.env.INTEGRITY_CALLBACK_API_URL ?? '').trim();
  if (!origin) return null;

  return `${origin.replace(/\/+$/, '')}${CALLBACK_PATH}`;
}

async function engineFetch(path: string, init: RequestInit): Promise<Response> {
  const config = readEngineConfig();
  if (!config) throw new IntegrityEngineError('Integrity engine is not configured', null, false);

  try {
    return await fetch(`${config.url}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${config.key}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {})
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'request failed';
    throw new IntegrityEngineError(`Integrity engine unreachable: ${message}`, null, true);
  }
}

async function assertOk(response: Response, action: string): Promise<void> {
  if (response.ok) return;

  const retryable = response.status >= 500 || response.status === 408 || response.status === 429;
  throw new IntegrityEngineError(
    `Integrity engine ${action} failed with ${response.status}`,
    response.status,
    retryable
  );
}

/**
 * Queues one check on the engine. Throws `IntegrityEngineError` (retryable for network errors, 408, 429
 * and 5xx).
 */
export async function submitIntegrityCheck(
  request: TIntegrityEngineCheckRequest
): Promise<TIntegrityEngineCheckAccepted> {
  const response = await engineFetch('/v1/checks', { method: 'POST', body: JSON.stringify(request) });
  await assertOk(response, 'check submission');

  const parsed = ZIntegrityEngineCheckAccepted.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new IntegrityEngineError('Integrity engine returned an invalid response', 502, true);

  return parsed.data;
}

/**
 * Asks the engine which members of one exercise share passages. Throws `IntegrityEngineError`.
 */
export async function requestIntegrityClusters(
  request: TIntegrityEngineClusterRequest
): Promise<TIntegrityEngineClusterResponse> {
  const response = await engineFetch('/v1/clusters', { method: 'POST', body: JSON.stringify(request) });
  await assertOk(response, 'cluster request');

  const parsed = ZIntegrityEngineClusterResponse.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new IntegrityEngineError('Integrity engine returned an invalid response', 502, true);

  return parsed.data;
}

/**
 * Removes documents from the tenant's corpus on the engine.
 */
export async function deleteIntegrityEngineDocuments(tenantId: string, documentIds: string[]): Promise<void> {
  for (let offset = 0; offset < documentIds.length; offset += 500) {
    const batch = documentIds.slice(offset, offset + 500);
    const response = await engineFetch('/v1/documents/delete', {
      method: 'POST',
      body: JSON.stringify({ tenantId, documentIds: batch })
    });
    await assertOk(response, 'document delete');
  }
}

/**
 * Purges everything the engine holds for an organization.
 */
export async function purgeIntegrityEngineTenant(tenantId: string): Promise<void> {
  const response = await engineFetch(`/v1/tenants/${encodeURIComponent(tenantId)}`, { method: 'DELETE' });
  await assertOk(response, 'tenant purge');
}
