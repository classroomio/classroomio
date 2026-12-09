/**
 * Svelte action: fades or slides a node in the first time it scrolls into view.
 * Server render and no-script visitors see the content already visible, and visitors who prefer reduced motion never get the animation.
 */
export function revealOnScroll(node: HTMLElement, animation: 'none' | 'fade' | 'slide-up' | undefined) {
  if (!animation || animation === 'none') return;
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  node.dataset.sbAnim = animation;
  node.classList.add('sb-anim-pre');

  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;

      node.classList.add('sb-anim-in');
      observer.disconnect();
    },
    { rootMargin: '0px 0px -10% 0px' }
  );
  observer.observe(node);

  return {
    destroy() {
      observer.disconnect();
    }
  };
}
