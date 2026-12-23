import { SvelteSet } from 'svelte/reactivity';

/** Elements on the page that the floating Ask AI button must not lie over. */
export const askAiObstacles = new SvelteSet<Element>();

/** Attachment for an element such as a video player: the Ask AI button hides while it would cover it. */
export function keepClearOfAskAi(element: Element): () => void {
  askAiObstacles.add(element);

  return () => {
    askAiObstacles.delete(element);
  };
}

/** Reports whether any of `elements` reaches the strip of the window between `top` and `bottom`. */
export function watchStrip(
  elements: Iterable<Element>,
  strip: { top: number; bottom: number; windowHeight: number },
  onChange: (isCovering: boolean) => void
): () => void {
  const covering = new Set<Element>();
  const above = Math.floor(strip.top);
  const below = Math.floor(strip.windowHeight - strip.bottom);
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) covering.add(entry.target);
        else covering.delete(entry.target);
      }

      onChange(covering.size > 0);
    },
    { rootMargin: `${-above}px 0px ${-below}px 0px` }
  );

  for (const element of elements) observer.observe(element);

  return () => observer.disconnect();
}
