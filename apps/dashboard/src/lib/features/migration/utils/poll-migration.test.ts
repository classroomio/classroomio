import { describe, expect, it, vi } from 'vitest';
import { MIGRATION_POLL_INTERVAL_MS, pollMigration } from './poll-migration';
import type { MigrationDetail } from './types';

const detail = (status: string) => ({ id: 'run', status }) as MigrationDetail;

function poll(reads: Array<MigrationDetail | undefined>) {
  const read = vi.fn(async () => reads.shift());
  const wait = vi.fn(async () => {});
  const onProgress = vi.fn();
  const result = pollMigration({
    read,
    wait,
    onProgress,
    isUnfinished: (migration) => migration.status === 'RUNNING'
  });

  return { result, read, wait, onProgress };
}

describe('pollMigration', () => {
  it('keeps following a running import after a read is refused', async () => {
    const { result, read, onProgress } = poll([detail('RUNNING'), undefined, detail('RUNNING'), detail('SUCCEEDED')]);

    expect(await result).toMatchObject({ status: 'SUCCEEDED' });
    expect(read).toHaveBeenCalledTimes(4);
    expect(onProgress).toHaveBeenCalledTimes(2);
  });

  it('gives up after ten failed reads in a row', async () => {
    const { result, read } = poll([detail('RUNNING')]);

    expect(await result).toBeNull();
    expect(read).toHaveBeenCalledTimes(11);
  });

  it('stays under the 120 status reads a minute the API allows', () => {
    expect(60_000 / MIGRATION_POLL_INTERVAL_MS).toBeLessThan(120);
  });
});
