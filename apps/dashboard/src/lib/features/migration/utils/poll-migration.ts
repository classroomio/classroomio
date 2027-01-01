import type { MigrationDetail } from './types';

export const MIGRATION_POLL_INTERVAL_MS = 3000;
const MAX_FAILED_READS = 10;

type PollMigrationOptions = {
  /** Returns nothing when the status could not be read. */
  read: () => Promise<MigrationDetail | undefined>;
  isUnfinished: (detail: MigrationDetail) => boolean;
  onProgress: (detail: MigrationDetail) => void;
  /** Rejects when polling is aborted. */
  wait: (milliseconds: number) => Promise<void>;
};

/** Reads a migration until it finishes. A failed read is tried again; returns null after too many in a row. */
export async function pollMigration({ read, isUnfinished, onProgress, wait }: PollMigrationOptions) {
  let failedReads = 0;

  while (true) {
    const detail = await read();

    if (detail) {
      if (!isUnfinished(detail)) return detail;

      failedReads = 0;
      onProgress(detail);
    } else {
      failedReads += 1;
      if (failedReads >= MAX_FAILED_READS) return null;
    }

    await wait(MIGRATION_POLL_INTERVAL_MS);
  }
}
