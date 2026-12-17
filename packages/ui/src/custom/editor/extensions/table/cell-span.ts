/** Reads a `colspan` or `rowspan` attribute, returning 1 when it is missing, invalid or below 1. */
export function parseCellSpan(element: HTMLElement, attribute: 'colspan' | 'rowspan'): number {
  const span = parseInt(element.getAttribute(attribute) ?? '', 10);

  return span >= 1 ? span : 1;
}
