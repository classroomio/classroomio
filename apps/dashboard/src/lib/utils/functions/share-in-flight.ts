const pendingRequests = new Map<string, Promise<unknown>>();

/**
 * Runs `request` once for concurrent callers that pass the same key: a caller arriving while the request is pending
 * gets the pending promise instead of starting an identical request. The key is free again once the request settles.
 */
export function shareInFlight<T>(key: string, request: () => Promise<T>): Promise<T> {
  const pending = pendingRequests.get(key);
  if (pending) return pending as Promise<T>;

  const started = request().finally(() => pendingRequests.delete(key));
  pendingRequests.set(key, started);

  return started;
}
