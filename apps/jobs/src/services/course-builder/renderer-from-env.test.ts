import { afterEach, describe, expect, it, vi } from 'vitest';

const available = vi.fn<() => Promise<boolean>>();

vi.mock('../../config/env', () => ({ env: {} }));
vi.mock('../../utils/logger', () => ({ log: { warn: vi.fn() } }));
vi.mock('./renderer', () => ({
  createRenderer: () => ({ available, close: vi.fn(async () => undefined), render: vi.fn() })
}));

const { closeRenderer, rendererFromEnv, RENDERER_PROBE_RETRY_MS } = await import('./renderer-from-env');

describe('rendererFromEnv', () => {
  afterEach(async () => {
    await closeRenderer();
    available.mockReset();
    vi.useRealTimers();
  });

  it('keeps a renderer that opened', async () => {
    available.mockResolvedValue(true);

    const first = await rendererFromEnv();
    const second = await rendererFromEnv();

    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(available).toHaveBeenCalledTimes(1);
  });

  it('keeps a failed probe for a while, then probes again', async () => {
    vi.useFakeTimers();
    available.mockResolvedValueOnce(false).mockResolvedValue(true);

    expect(await rendererFromEnv()).toBeNull();
    expect(await rendererFromEnv()).toBeNull();
    expect(available).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(RENDERER_PROBE_RETRY_MS);

    expect(await rendererFromEnv()).not.toBeNull();
    expect(available).toHaveBeenCalledTimes(2);
  });
});
