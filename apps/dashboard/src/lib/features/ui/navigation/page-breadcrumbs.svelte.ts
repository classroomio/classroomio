import type { BreadcrumbItem } from './breadcrumb';

/**
 * Crumbs a page appends after the route's own breadcrumbs, for trails the route cannot derive,
 * such as a kb page's space and parent pages. The page clears them when it unmounts.
 */
class PageBreadcrumbs {
  items = $state<BreadcrumbItem[]>([]);

  set(items: BreadcrumbItem[]) {
    this.items = items;
  }

  clear() {
    this.items = [];
  }
}

export const pageBreadcrumbs = new PageBreadcrumbs();
