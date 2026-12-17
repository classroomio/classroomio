/** Deep-copies a value that may hold Svelte `$state` proxies. Never throws: uncloneable leaves are kept by reference. */
export function snapshotState<T>(value: T): T {
  return $state.snapshot(value) as T;
}
