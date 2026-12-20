import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

const FRAME_MS = 16;

/** Counts from 0 to `target` over `durationMs` with an ease-out curve; jumps straight to `target` under reduced motion. */
export function useCountUp(target: number, durationMs: number) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (cancelled) return;

      if (reduced || target <= 0) {
        setValue(target);
        return;
      }

      const start = Date.now();
      timer = setInterval(() => {
        const progress = Math.min(1, (Date.now() - start) / durationMs);
        const eased = 1 - (1 - progress) ** 3;
        setValue(Math.round(target * eased));
        if (progress >= 1 && timer) clearInterval(timer);
      }, FRAME_MS);
    });

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [target, durationMs]);

  return value;
}
