type ServerErrorNode = { type: 'error'; status?: number; error: unknown };

function isServerErrorNode(error: unknown): error is ServerErrorNode {
  return typeof error === 'object' && error !== null && 'type' in error && error.type === 'error' && 'error' in error;
}

/**
 * The status to report for an error SvelteKit passes to the client `handleError` hook.
 * When a link preload replays a server `load` error, SvelteKit hands over the raw
 * server error node and reports it as 500, so its own status is used instead.
 */
export function getLoadErrorStatus(error: unknown, reportedStatus: number): number {
  if (!isServerErrorNode(error)) return reportedStatus;

  return error.status ?? reportedStatus;
}
