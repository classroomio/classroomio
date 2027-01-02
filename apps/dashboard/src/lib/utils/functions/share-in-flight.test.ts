import { describe, expect, it, vi } from 'vitest';
import { shareInFlight } from './share-in-flight';

describe('shareInFlight', () => {
  it('runs one request for concurrent callers with the same key', async () => {
    const request = vi.fn(() => Promise.resolve('rows'));

    const results = await Promise.all([shareInFlight('sidebar', request), shareInFlight('sidebar', request)]);

    expect(request).toHaveBeenCalledTimes(1);
    expect(results).toEqual(['rows', 'rows']);
  });

  it('runs separate requests for different keys', async () => {
    const request = vi.fn(() => Promise.resolve());

    await Promise.all([shareInFlight('org-a', request), shareInFlight('org-b', request)]);

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('starts a new request once the previous one settled, including after a failure', async () => {
    const failing = vi.fn(() => Promise.reject(new Error('offline')));
    await expect(shareInFlight('team', failing)).rejects.toThrow('offline');

    const request = vi.fn(() => Promise.resolve());
    await shareInFlight('team', request);
    await shareInFlight('team', request);

    expect(request).toHaveBeenCalledTimes(2);
  });
});
