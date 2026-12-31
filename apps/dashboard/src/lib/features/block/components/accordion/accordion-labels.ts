import type { AccordionBlockLabels } from '@cio/ui/custom/block';
import { t } from '$lib/utils/functions/translations';
import type { AccordionItemCopy } from './accordion-utils';

const KEY = 'course.navItem.lessons.materials.blocks.accordion';

/**
 * Reads the labels through `translate`; pass `$t` from a component so they follow the active locale.
 */
export function getAccordionLabels(translate: typeof t.get = t.get): AccordionBlockLabels {
  return {
    untitledItem: translate(`${KEY}.untitled_item`),
    titlePlaceholder: translate(`${KEY}.title_placeholder`),
    bodyPlaceholder: translate(`${KEY}.body_placeholder`),
    addItem: translate(`${KEY}.add_item`),
    removeItem: translate(`${KEY}.remove_item`)
  };
}

export function getNewItemTitle(): string {
  return t.get(`${KEY}.new_item`);
}

export function getAccordionExampleCopy(): AccordionItemCopy[] {
  return [1, 2, 3].map((number) => ({
    title: t.get(`${KEY}.example.title_${number}`),
    body: t.get(`${KEY}.example.body_${number}`)
  }));
}
