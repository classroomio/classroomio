/**
 * Calls `onEnter` once when the element first scrolls into view, or straight away when motion is reduced.
 */
export function inView(node: HTMLElement, onEnter: () => void) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    onEnter();
    return {};
  }

  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;

      onEnter();
      observer.disconnect();
    },
    { threshold: 0.2, rootMargin: '0px 0px -60px 0px' }
  );
  observer.observe(node);

  return { destroy: () => observer.disconnect() };
}

/**
 * Runs `tick` every `everyMs` only while the element is on screen and motion is allowed.
 * When motion is reduced, calls `settle` once so the visual shows its finished state instead.
 */
export function loopWhileVisible(
  node: HTMLElement,
  options: { tick: () => void; everyMs: number; settle: () => void }
) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    options.settle();
    return {};
  }

  let timer: ReturnType<typeof setInterval> | null = null;
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return stop();
    if (!timer) timer = setInterval(() => options.tick(), options.everyMs);
  });
  observer.observe(node);

  return {
    destroy: () => {
      stop();
      observer.disconnect();
    }
  };
}
