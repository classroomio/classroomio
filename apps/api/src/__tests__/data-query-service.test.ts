import { describe, expect, it, vi } from 'vitest';

import { DataQueryError } from '@cio/db/queries/data-query';
import { DATA_QUERY_LIMITS } from '@cio/utils/constants/data-query';
import { parseQuery } from '@cio/utils/query-language';

import { acquireDataQuerySlot, type DataQuerySlotStore } from '@api/services/data-query/slots';
import { toDataQueryErrorReply } from '@api/services/data-query/errors';
import { getKeyDataQueryPrincipal } from '@api/services/data-query/principal';
import { AppError } from '@api/utils/errors';

/** A sorted set per key, with the same commands and order the slot code sends. */
function slotStore() {
  const sets = new Map<string, Map<string, number>>();
  const store = {
    isReady: true,
    multi() {
      const ops: Array<() => unknown> = [];
      const chain = {
        zRemRangeByScore(key: string, _min: string, max: number) {
          ops.push(() => {
            const set = sets.get(key) ?? new Map();
            for (const [member, score] of set) if (score <= max) set.delete(member);
            return 0;
          });
          return chain;
        },
        zAdd(key: string, entry: { score: number; value: string }, options?: { XX?: boolean; CH?: boolean }) {
          ops.push(() => {
            const set = sets.get(key) ?? new Map();
            const previous = set.get(entry.value);
            if (options?.XX && previous === undefined) return 0;
            set.set(entry.value, entry.score);
            sets.set(key, set);
            if (options?.CH) return previous === entry.score ? 0 : 1;
            return previous === undefined ? 1 : 0;
          });
          return chain;
        },
        zScore(key: string, member: string) {
          ops.push(() => sets.get(key)?.get(member) ?? null);
          return chain;
        },
        zCard(key: string) {
          ops.push(() => sets.get(key)?.size ?? 0);
          return chain;
        },
        pExpire() {
          ops.push(() => 1);
          return chain;
        },
        async exec() {
          return ops.map((op) => op());
        }
      };
      return chain;
    },
    async zRem(key: string, member: string) {
      return sets.get(key)?.delete(member) ? 1 : 0;
    }
  };
  return { store: store as unknown as DataQuerySlotStore, sets };
}

const key = (overrides: Record<string, unknown>) =>
  ({ id: 'k', organizationId: 'org', createdByProfileId: 'p', type: 'api', scopes: [], ...overrides }) as never;

describe('data query slots', () => {
  it('admits two queries per organization, refuses the third with QUERY_BUSY, and frees a slot on release', async () => {
    const { store } = slotStore();
    const first = await acquireDataQuerySlot('org', 5_000, store);
    await acquireDataQuerySlot('org', 5_000, store);

    const refused = await acquireDataQuerySlot('org', 5_000, store).catch((error) => error);
    expect(refused).toBeInstanceOf(DataQueryError);
    expect(refused.code).toBe('QUERY_BUSY');

    await acquireDataQuerySlot('other-org', 5_000, store);
    await first.release();
    await expect(acquireDataQuerySlot('org', 5_000, store)).resolves.toHaveProperty('release');
  });

  it('does not keep a refused request in the set', async () => {
    const { store, sets } = slotStore();
    await acquireDataQuerySlot('org', 5_000, store);
    await acquireDataQuerySlot('org', 5_000, store);
    await acquireDataQuerySlot('org', 5_000, store).catch(() => undefined);

    expect(sets.get('data_query:running:org')?.size).toBe(DATA_QUERY_LIMITS.maxConcurrentQueriesPerOrg);
  });

  it('frees the slot of a request that never released it once its timeout has passed', async () => {
    const { store } = slotStore();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await acquireDataQuerySlot('org', 5_000, store);
      await acquireDataQuerySlot('org', 5_000, store);
      vi.setSystemTime(Date.now() + 11_000);

      await expect(acquireDataQuerySlot('org', 5_000, store)).resolves.toHaveProperty('release');
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets the query run without Redis outside production', async () => {
    const slot = await acquireDataQuerySlot('org', 5_000, { isReady: false } as DataQuerySlotStore);
    await expect(slot.renew()).resolves.toBeUndefined();
    await expect(slot.release()).resolves.toBeUndefined();
  });

  it('keeps a slot renewed when its query starts, so a late start still counts toward the limit', async () => {
    const { store } = slotStore();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const waiting = await acquireDataQuerySlot('org', 5_000, store);
      await acquireDataQuerySlot('org', 5_000, store);
      vi.setSystemTime(Date.now() + 4_000);
      await waiting.renew();
      vi.setSystemTime(Date.now() + 8_000);

      await acquireDataQuerySlot('org', 5_000, store);
      const refused = await acquireDataQuerySlot('org', 5_000, store).catch((error) => error);
      expect(refused.code).toBe('QUERY_BUSY');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renews a slot in the same millisecond it was taken', async () => {
    const { store } = slotStore();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const slot = await acquireDataQuerySlot('org', 5_000, store);

      await expect(slot.renew()).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses to start a query whose slot expired and was taken while it waited', async () => {
    const { store } = slotStore();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const waiting = await acquireDataQuerySlot('org', 5_000, store);
      await acquireDataQuerySlot('org', 5_000, store);
      vi.setSystemTime(Date.now() + 11_000);
      await acquireDataQuerySlot('org', 5_000, store);

      const refused = await waiting.renew().catch((error) => error);
      expect(refused).toBeInstanceOf(DataQueryError);
      expect(refused.code).toBe('QUERY_BUSY');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('data query principal', () => {
  it('refuses Zapier keys, and keys without data:read', () => {
    expect(() => getKeyDataQueryPrincipal(key({ type: 'zapier', scopes: ['data:read'] }))).toThrow(AppError);
    expect(() => getKeyDataQueryPrincipal(key({ scopes: ['public_api:*'] }))).toThrow(AppError);
    expect(() => getKeyDataQueryPrincipal(key({ scopes: ['data:read:pii'] }))).toThrow(AppError);
  });

  it('keeps only the data scopes the key holds', () => {
    expect(getKeyDataQueryPrincipal(key({ scopes: ['public_api:*', 'data:read'] }))).toEqual({
      orgId: 'org',
      actorId: 'p',
      scopes: ['data:read']
    });
    expect(getKeyDataQueryPrincipal(key({ type: 'mcp', scopes: ['data:read:pii', 'data:read'] })).scopes).toEqual([
      'data:read',
      'data:read:pii'
    ]);
  });
});

describe('data query error replies', () => {
  it('answers a language error with its status and the public API error shape, without empty fields', () => {
    const error = (() => {
      try {
        parseQuery('SELECT FROM courses');
      } catch (caught) {
        return caught;
      }
    })();
    const reply = toDataQueryErrorReply(error)!;

    expect(reply.status).toBe(400);
    expect(reply.body).toMatchObject({ success: false, code: 'QUERY_PARSE_ERROR', line: 1 });
    expect(Object.values(reply.body)).not.toContain(undefined);
  });

  it.each([
    ['QUERY_TIMEOUT', 422],
    ['QUERY_BUSY', 429],
    ['QUERY_UNAVAILABLE', 503]
  ] as const)('answers %s with %i', (code, status) => {
    const reply = toDataQueryErrorReply(new DataQueryError(code, 'message'))!;

    expect(reply.status).toBe(status);
    expect(reply.body).toMatchObject({ success: false, code, error: 'message' });
    expect('retryAfterSeconds' in reply.body).toBe(code === 'QUERY_BUSY');
  });

  it('leaves any other error to the generic handler', () => {
    expect(toDataQueryErrorReply(new Error('relation "course" does not exist'))).toBeNull();
  });
});
