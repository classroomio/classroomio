import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { watchRequestsInFlight } from './in-flight';

type Finish = (entries: { name: string; startTime: number }[]) => void;

let finish: Finish;
const disconnect = vi.fn();

describe('requests in flight', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    disconnect.mockClear();
    vi.stubGlobal(
      'PerformanceObserver',
      class {
        constructor(callback: (list: { getEntries: () => unknown[] }) => void) {
          finish = (entries) => callback({ getEntries: () => entries });
        }
        observe() {}
        disconnect = disconnect;
      }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reports a request to the origin that had already started', () => {
    const onFinished = vi.fn();
    watchRequestsInFlight('https://video.test/', onFinished);

    finish([{ name: 'https://video.test/save', startTime: 900 }]);

    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it('ignores later requests and other origins', () => {
    const onFinished = vi.fn();
    watchRequestsInFlight('https://video.test', onFinished);

    finish([
      { name: 'https://video.test/save', startTime: 1100 },
      { name: 'https://api.test/save', startTime: 900 }
    ]);

    expect(onFinished).not.toHaveBeenCalled();
  });

  it('stops when asked and by itself after a minute', () => {
    watchRequestsInFlight('https://video.test', vi.fn())();
    expect(disconnect).toHaveBeenCalledTimes(1);

    watchRequestsInFlight('https://video.test', vi.fn());
    vi.advanceTimersByTime(60_000);
    expect(disconnect).toHaveBeenCalledTimes(2);
  });
});
