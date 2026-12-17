/**
 * Runs `work`, calling `beat` every `intervalMs` until it settles. A failed beat never fails the work.
 */
export async function withHeartbeat<T>(
  work: () => Promise<T>,
  beat: () => Promise<unknown>,
  intervalMs: number,
  onBeatError: (error: unknown) => void = () => {}
): Promise<T> {
  const timer = setInterval(() => {
    beat().catch(onBeatError);
  }, intervalMs);

  try {
    return await work();
  } finally {
    clearInterval(timer);
  }
}
