import { randomUUID } from 'node:crypto';

import { env } from '@cio/core/config/env';
import { logRedisUnavailableOnce, redis, type RedisClient } from '@cio/core/utils/redis/redis';
import { DataQueryError } from '@cio/db/queries/data-query';
import { DATA_QUERY_LIMITS } from '@cio/utils/constants/data-query';

/** A slot outlives its query's timeout by this much, so a crashed request frees its slot soon after. */
const SLOT_MARGIN_MS = 5_000;
const SLOT_KEY_TTL_MS = DATA_QUERY_LIMITS.exportStatementTimeoutMs + SLOT_MARGIN_MS;

export type DataQuerySlotStore = Pick<RedisClient, 'multi' | 'zRem' | 'isReady'>;
/** `renew` restarts the slot's lifetime when the query starts, or throws QUERY_BUSY if the slot already expired. */
export type DataQuerySlot = { renew: () => Promise<void>; release: () => Promise<void> };

const busy = () =>
  new DataQueryError(
    'QUERY_BUSY',
    `This organization already has ${DATA_QUERY_LIMITS.maxConcurrentQueriesPerOrg} queries running. Try again in a moment.`
  );
const unavailable = () =>
  new DataQueryError('QUERY_UNAVAILABLE', 'Data queries are unavailable right now. Try again later.');

/**
 * Takes one of the organization's concurrent query slots, or throws QUERY_BUSY. Each slot is a sorted-set member whose
 * score is when it expires, so a slot a crashed request never released frees itself. Two requests racing for the last
 * slot can both be refused, but never both admitted. Without Redis it refuses in production and lets the query run
 * everywhere else.
 */
export async function acquireDataQuerySlot(
  orgId: string,
  statementTimeoutMs: number,
  store: DataQuerySlotStore = redis
): Promise<DataQuerySlot> {
  const open: DataQuerySlot = { renew: async () => {}, release: async () => {} };

  if (!store.isReady) {
    if (env.NODE_ENV === 'production') throw unavailable();
    return open;
  }

  const key = `data_query:running:${orgId}`;
  const slot = randomUUID();
  const now = Date.now();
  let running: number;

  try {
    const results = await store
      .multi()
      .zRemRangeByScore(key, '-inf', now)
      .zAdd(key, { score: now + statementTimeoutMs + SLOT_MARGIN_MS, value: slot })
      .zCard(key)
      .pExpire(key, SLOT_KEY_TTL_MS)
      .exec();
    running = Number(results?.[2]);
    if (!Number.isFinite(running)) throw new Error('Data query slot count missing');
  } catch (error) {
    logRedisUnavailableOnce('Redis data query slots unavailable', error);
    if (env.NODE_ENV === 'production') throw unavailable();
    return open;
  }

  const release = async () => {
    await store
      .zRem(key, slot)
      .catch((error) => logRedisUnavailableOnce('Redis data query slot release failed', error));
  };

  if (running > DATA_QUERY_LIMITS.maxConcurrentQueriesPerOrg) {
    await release();
    throw busy();
  }

  const renew = async () => {
    let isHeld: boolean;
    try {
      const results = await store
        .multi()
        .zAdd(key, { score: Date.now() + statementTimeoutMs + SLOT_MARGIN_MS, value: slot }, { XX: true })
        .zScore(key, slot)
        .pExpire(key, SLOT_KEY_TTL_MS)
        .exec();
      if (!results) throw new Error('Data query slot renewal missing');
      isHeld = results[1] !== null;
    } catch (error) {
      logRedisUnavailableOnce('Redis data query slot renewal failed', error);
      if (env.NODE_ENV === 'production') throw unavailable();
      return;
    }
    if (!isHeld) throw busy();
  };

  return { renew, release };
}
