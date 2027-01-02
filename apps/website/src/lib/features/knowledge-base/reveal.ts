import { inView } from './in-view';

/** Adds the `in` class once the element scrolls into view, so CSS can play its entrance. */
export function reveal(node: HTMLElement) {
  node.classList.add('rv');

  return inView(node, () => node.classList.add('in'));
}
