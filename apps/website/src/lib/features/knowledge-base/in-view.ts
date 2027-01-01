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
