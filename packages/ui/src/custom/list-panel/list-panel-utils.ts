import type { ListPanelItem } from './types';

/** The items whose label, description or keywords contain the query, ignoring case. An empty query keeps every item. */
export function filterListPanelItems(items: ListPanelItem[], query: string): ListPanelItem[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return items;

  return items.filter((item) => {
    const searchableTerms = [item.label, item.description ?? '', ...(item.keywords ?? [])];

    return searchableTerms.some((term) => term.toLowerCase().includes(normalizedQuery));
  });
}
