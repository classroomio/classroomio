import {
  KB_BUILT_IN_TEMPLATES,
  kbPageCoverUrl,
  kbTemplatePreviewHtml,
  type KbBuiltInTemplate,
  type KbTemplatePage
} from '@cio/utils/constants/kb-page-templates';
import { pickDefaultKbPageCover } from './kb-page-covers';
import type { KbPageTemplates, KbTemplatePickerCategory, KbTemplatePickerItem } from './types';

const THUMBNAIL_WIDTH = 640;

function subPageTitles(templatePage: KbTemplatePage): string[] {
  return (templatePage.children ?? []).flatMap((child) => [child.title, ...subPageTitles(child)]);
}

function builtInPickerItem(template: KbBuiltInTemplate): KbTemplatePickerItem {
  return {
    key: `built_in:${template.id}`,
    source: 'built_in',
    id: template.id,
    category: template.category,
    title: template.title,
    description: template.description,
    icon: template.icon,
    coverUrl: kbPageCoverUrl(template.coverPhotoId, THUMBNAIL_WIDTH),
    html: kbTemplatePreviewHtml(template),
    subPageTitles: subPageTitles(template)
  };
}

function savedPickerItem(template: KbPageTemplates[number], untitled: string): KbTemplatePickerItem {
  const plainText = template.plainText?.replace(/\s+/g, ' ').trim() ?? '';
  const fallbackCover = pickDefaultKbPageCover(template.id);
  const coverUrl = template.coverImageUrl ?? kbPageCoverUrl(fallbackCover.id, THUMBNAIL_WIDTH);

  return {
    key: `saved:${template.id}`,
    source: 'saved',
    id: template.id,
    category: 'saved',
    title: template.title?.trim() || untitled,
    description: plainText,
    icon: template.icon,
    coverUrl,
    html: template.content ?? '',
    subPageTitles: []
  };
}

/** Built-in templates in catalogue order, then the organization's saved templates. */
export function buildKbTemplatePickerItems(savedTemplates: KbPageTemplates, untitled: string): KbTemplatePickerItem[] {
  const builtIn = KB_BUILT_IN_TEMPLATES.map(builtInPickerItem);
  const saved = savedTemplates.map((template) => savedPickerItem(template, untitled));

  return [...builtIn, ...saved];
}

export function filterKbTemplatePickerItems(
  items: KbTemplatePickerItem[],
  category: KbTemplatePickerCategory,
  query: string
): KbTemplatePickerItem[] {
  const needle = query.trim().toLowerCase();
  const inCategory = category === 'all' ? items : items.filter((item) => item.category === category);

  if (!needle) return inCategory;

  return inCategory.filter((item) =>
    [item.title, item.description, ...item.subPageTitles].some((text) => text.toLowerCase().includes(needle))
  );
}

export function countKbTemplatePickerItems(
  items: KbTemplatePickerItem[],
  category: KbTemplatePickerCategory,
  query: string
) {
  return filterKbTemplatePickerItems(items, category, query).length;
}

function templateDestinationStorageKey(orgId: string) {
  return `kb-template-destination:${orgId}`;
}

/** The destination last picked in the template picker: `private` or a space id. */
export function readKbTemplateDestination(orgId: string): string | null {
  if (typeof window === 'undefined') return null;

  try {
    return window.localStorage.getItem(templateDestinationStorageKey(orgId));
  } catch {
    return null;
  }
}

export function saveKbTemplateDestination(orgId: string, destination: string) {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(templateDestinationStorageKey(orgId), destination);
  } catch {
    return;
  }
}
