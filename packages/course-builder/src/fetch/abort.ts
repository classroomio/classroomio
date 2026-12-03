import type { FetchOptions } from './types';

/** Settles as `work` does, or rejects with the signal's reason as soon as it aborts. */
export function untilAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) {
    work.catch(() => undefined);

    return Promise.reject(signal.reason);
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      }
    );
  });
}

/** The request options with `signal` added, so the request ends when either signal aborts. */
export function withSignal(
  options: FetchOptions | undefined,
  signal: AbortSignal | undefined
): FetchOptions | undefined {
  if (!signal) return options;

  const combined = options?.signal ? AbortSignal.any([options.signal, signal]) : signal;

  return { ...options, signal: combined };
}
