import { createHmac, timingSafeEqual } from 'node:crypto';

import type { ServiceReceiptPayload } from './service-client';

/** JSON with object keys sorted, so both sides sign exactly the same bytes. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);

  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`);

  return `{${entries.join(',')}}`;
}

export function signReceiptPayload(payload: Record<string, unknown>, serviceKey: string): string {
  return createHmac('sha256', serviceKey).update(canonicalJson(payload)).digest('hex');
}

function isFiniteCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function hasReceiptShape(payload: unknown): payload is ServiceReceiptPayload {
  if (!payload || typeof payload !== 'object') return false;

  const candidate = payload as Partial<ServiceReceiptPayload>;

  return (
    typeof candidate.videoId === 'string' &&
    typeof candidate.organizationId === 'string' &&
    typeof candidate.lessonId === 'string' &&
    typeof candidate.llm === 'object' &&
    candidate.llm !== null &&
    isFiniteCount(candidate.llm.promptTokens) &&
    isFiniteCount(candidate.llm.completionTokens) &&
    typeof candidate.tts === 'object' &&
    candidate.tts !== null &&
    isFiniteCount(candidate.tts.characters)
  );
}

export interface VerifiedServiceReceipt {
  payload: ServiceReceiptPayload;
  signature: string;
}

/**
 * Proves a usage receipt came from our service before any credit is touched, so a caller
 * who fabricates a `done` event over a relayed stream cannot bill an organization.
 *
 * The signature is the identity of one generation: metering is claimed per signature, so a
 * receipt delivered twice charges once.
 */
export function verifyServiceReceipt(receipt: unknown, serviceKey: string): VerifiedServiceReceipt | null {
  if (!receipt || typeof receipt !== 'object') return null;

  const { receipt: payload, signature } = receipt as { receipt?: unknown; signature?: unknown };

  if (!hasReceiptShape(payload) || typeof signature !== 'string') return null;

  const expected = Buffer.from(signReceiptPayload(payload as unknown as Record<string, unknown>, serviceKey), 'utf8');
  const received = Buffer.from(signature.trim().toLowerCase(), 'utf8');

  if (expected.length !== received.length) return null;
  if (!timingSafeEqual(expected, received)) return null;

  return { payload, signature: signature.trim().toLowerCase() };
}
