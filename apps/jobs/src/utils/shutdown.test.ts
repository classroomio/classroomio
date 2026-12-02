import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadShutdown() {
  const signalHandlers = new Map<string, () => void>();
  vi.spyOn(process, 'on').mockImplementation(((event: string, handler: () => void) => {
    signalHandlers.set(event, handler);
    return process;
  }) as typeof process.on);
  const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  const { registerWorkerShutdown } = await import('./shutdown');

  return { registerWorkerShutdown, exit, sendSignal: (signal: string) => signalHandlers.get(signal)!() };
}

describe('registerWorkerShutdown', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('exits only after every registered worker has closed', async () => {
    const { registerWorkerShutdown, exit, sendSignal } = await loadShutdown();
    const closed: string[] = [];
    let finishSlowWorker = () => {};

    registerWorkerShutdown('fast', async () => {
      closed.push('fast');
    });
    registerWorkerShutdown(
      'slow',
      () =>
        new Promise<void>((resolve) => {
          finishSlowWorker = () => {
            closed.push('slow');
            resolve();
          };
        })
    );

    sendSignal('SIGTERM');
    await vi.waitFor(() => expect(closed).toEqual(['fast']));
    expect(exit).not.toHaveBeenCalled();

    finishSlowWorker();
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
    expect(closed).toEqual(['fast', 'slow']);
  });

  it('exits with 1 when a worker fails to close', async () => {
    const { registerWorkerShutdown, exit, sendSignal } = await loadShutdown();

    registerWorkerShutdown('broken', () => {
      throw new Error('close failed');
    });
    sendSignal('SIGINT');

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
  });

  it('exits at once on a second signal', async () => {
    const { registerWorkerShutdown, exit, sendSignal } = await loadShutdown();

    registerWorkerShutdown('stuck', () => new Promise<void>(() => {}));
    sendSignal('SIGTERM');
    sendSignal('SIGTERM');

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
  });
});
