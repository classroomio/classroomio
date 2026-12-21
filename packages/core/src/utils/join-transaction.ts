import { db, type DbOrTxClient } from '@cio/db/drizzle';

/**
 * A caller's open transaction for a service to write in. The service queues its side effects
 * (cache invalidation, analytics, webhooks, `touchCourseUpdatedAt`) in `sideEffects` instead of running
 * them; the caller runs them with {@link runSideEffects} once its transaction commits.
 */
export type TJoinTransaction = {
  tx: DbOrTxClient;
  sideEffects: Array<() => Promise<void>>;
};

export function joinClient(join?: TJoinTransaction): DbOrTxClient {
  return join?.tx ?? db;
}

export async function afterCommit(join: TJoinTransaction | undefined, effect: () => unknown): Promise<void> {
  if (!join) {
    await effect();
    return;
  }

  join.sideEffects.push(async () => {
    await effect();
  });
}

export async function runSideEffects(sideEffects: Array<() => Promise<void>>): Promise<void> {
  for (const run of sideEffects) {
    try {
      await run();
    } catch (error) {
      console.error('post-commit side effect error:', error);
    }
  }
}
