import { assignKbHeadingAnchors, findKbHeadingAnchor } from '@cio/utils/functions/kb-heading-anchors';

const HEADING_SELECTOR = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((tag) => `[data-block-id] ${tag}`).join(', ');
const HIGHLIGHT_MS = 1600;
const DEFAULT_WAIT_MS = 5000;
const REALIGN_DELAY_MS = 900;
const REALIGN_TOLERANCE_PX = 8;

export type KbHeadingTarget = {
  element: HTMLElement;
  id: string | null;
  anchor: string;
  title: string;
  level: number;
};

/** The headings of the page blocks inside `root`, in reading order, with their stable ids and readable anchors. */
export function readKbHeadingTargets(root: ParentNode): KbHeadingTarget[] {
  const headings = [...root.querySelectorAll<HTMLElement>(HEADING_SELECTOR)].flatMap((element) => {
    const title = element.textContent?.trim() ?? '';
    if (!title) return [];

    const id = element.dataset.tocId || null;
    const level = Number(element.tagName.slice(1));

    return [{ element, id, title, level }];
  });

  return assignKbHeadingAnchors(headings);
}

/** The heading a URL fragment names, by stable id or readable anchor, or null when it is not on the page. */
export function findKbHeadingTarget(root: ParentNode, fragment: string | null): KbHeadingTarget | null {
  if (!fragment) return null;

  return findKbHeadingAnchor(readKbHeadingTargets(root), { id: fragment, anchor: fragment });
}

/**
 * Resolves with the heading `fragment` names once it is rendered inside `root`, or null when it does not appear
 * within `timeoutMs`, as happens when the heading was deleted.
 */
export function waitForKbHeadingTarget(
  root: HTMLElement,
  fragment: string,
  timeoutMs = DEFAULT_WAIT_MS
): { promise: Promise<KbHeadingTarget | null>; cancel: () => void } {
  let cancel = () => {};

  const promise = new Promise<KbHeadingTarget | null>((resolve) => {
    const found = findKbHeadingTarget(root, fragment);
    if (found) {
      resolve(found);

      return;
    }

    const observer = new MutationObserver(() => {
      const target = findKbHeadingTarget(root, fragment);
      if (!target) return;

      finish(target);
    });
    const timer = setTimeout(() => finish(null), timeoutMs);

    function finish(target: KbHeadingTarget | null) {
      observer.disconnect();
      clearTimeout(timer);
      resolve(target);
    }

    cancel = () => {
      observer.disconnect();
      clearTimeout(timer);
    };
    observer.observe(root, { childList: true, subtree: true, characterData: true });
  });

  return { promise, cancel };
}

/**
 * Scrolls a heading into view below any sticky header (its CSS `scroll-margin-top`) and briefly highlights it.
 * The highlight is an animation, so it never changes the heading's markup inside an editor.
 */
export function revealKbHeading(element: HTMLElement, behavior: ScrollBehavior = 'smooth') {
  element.scrollIntoView({ behavior, block: 'start' });
  realignAfterLayoutShift(element);

  if (typeof element.animate !== 'function') return;

  element.animate(
    [
      { backgroundColor: 'rgb(250 204 21 / 0.35)', boxShadow: '0 0 0 6px rgb(250 204 21 / 0.35)', borderRadius: '4px' },
      { backgroundColor: 'rgb(250 204 21 / 0)', boxShadow: '0 0 0 6px rgb(250 204 21 / 0)', borderRadius: '4px' }
    ],
    { duration: HIGHLIGHT_MS, easing: 'ease-out' }
  );
}

/**
 * Blocks above the heading (charts, steps, images) can still be growing while the page scrolls, which leaves the
 * heading out of view. Scrolls it back once, unless the reader has started scrolling themselves.
 */
function realignAfterLayoutShift(element: HTMLElement) {
  const userEvents = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;
  let hasUserScrolled = false;
  const markUserScroll = () => (hasUserScrolled = true);
  for (const type of userEvents) window.addEventListener(type, markUserScroll, { once: true, passive: true });

  setTimeout(() => {
    for (const type of userEvents) window.removeEventListener(type, markUserScroll);
    if (hasUserScrolled || !element.isConnected) return;

    const marginTop = Number.parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
    const offset = Math.abs(element.getBoundingClientRect().top - marginTop);
    if (offset > REALIGN_TOLERANCE_PX) element.scrollIntoView({ behavior: 'instant', block: 'start' });
  }, REALIGN_DELAY_MS);
}

/** The decoded fragment of the current URL, or null. */
export function readLocationFragment(): string | null {
  const raw = window.location.hash.slice(1);
  if (!raw) return null;

  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Shows `anchor` as the URL fragment without a navigation, or removes the fragment when it is null. */
export function replaceLocationFragment(anchor: string | null) {
  const url = new URL(window.location.href);
  url.hash = anchor ?? '';
  const next = anchor ? url.href : url.href.replace(/#$/, '');
  if (next === window.location.href) return;

  history.replaceState(history.state, '', next);
}

/**
 * Opens the section the current URL fragment names inside `root`: scrolls to it, highlights it and rewrites a
 * stable-id fragment to the heading's readable anchor. A fragment whose heading is gone leaves the page at the top
 * and drops the fragment. Returns a function that stops waiting for the heading.
 */
export function revealLocationKbHeading(root: HTMLElement, options: { timeoutMs?: number } = {}): () => void {
  const fragment = readLocationFragment();
  if (!fragment) return () => {};

  const waiting = waitForKbHeadingTarget(root, fragment, options.timeoutMs);
  let isCancelled = false;

  void waiting.promise.then((target) => {
    if (isCancelled || readLocationFragment() !== fragment) return;

    replaceLocationFragment(target?.anchor ?? null);
    if (target) revealKbHeading(target.element);
  });

  return () => {
    isCancelled = true;
    waiting.cancel();
  };
}
