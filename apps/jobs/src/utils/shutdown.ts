import { log } from './logger';

type CloseWorker = () => Promise<void>;

const workerClosers = new Map<string, CloseWorker>();
let isShuttingDown = false;

async function shutdownAllWorkers(signal: string): Promise<void> {
  if (isShuttingDown) {
    log.warn('workers-shutdown-forced', { signal });
    process.exit(1);
  }

  isShuttingDown = true;
  const workers = [...workerClosers];
  log.info('workers-shutdown', { signal, workers: workers.map(([workerName]) => workerName) });

  const results = await Promise.allSettled(workers.map(([, closeWorker]) => Promise.resolve().then(closeWorker)));
  let hasFailure = false;

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') return;

    hasFailure = true;
    log.error('worker-shutdown-failed', { worker: workers[index][0], reason: String(result.reason) });
  });

  process.exit(hasFailure ? 1 : 0);
}

/**
 * Registers a worker's close step. On SIGTERM or SIGINT the process exits only after every
 * registered worker has closed, so a job in progress in one worker is not cut off by another.
 * A second signal exits at once.
 */
export function registerWorkerShutdown(workerName: string, closeWorker: CloseWorker): void {
  if (workerClosers.size === 0) {
    process.on('SIGTERM', () => void shutdownAllWorkers('SIGTERM'));
    process.on('SIGINT', () => void shutdownAllWorkers('SIGINT'));
  }

  workerClosers.set(workerName, closeWorker);
}
