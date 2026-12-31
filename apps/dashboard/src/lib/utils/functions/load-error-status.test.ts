import { describe, expect, it } from 'vitest';
import { getLoadErrorStatus } from './load-error-status';

describe('getLoadErrorStatus', () => {
  it('uses the status of a server load error replayed by a preload', () => {
    const serverErrorNode = { type: 'error', status: 404, error: { message: 'Course not found' } };

    expect(getLoadErrorStatus(serverErrorNode, 500)).toBe(404);
  });

  it('keeps the reported status when the server node carries none', () => {
    const serverErrorNode = { type: 'error', error: { message: 'Failed' } };

    expect(getLoadErrorStatus(serverErrorNode, 500)).toBe(500);
  });

  it('keeps the reported status for real exceptions', () => {
    expect(getLoadErrorStatus(new TypeError('boom'), 500)).toBe(500);
    expect(getLoadErrorStatus({ type: 'redirect', location: '/' }, 500)).toBe(500);
    expect(getLoadErrorStatus(null, 500)).toBe(500);
  });
});
