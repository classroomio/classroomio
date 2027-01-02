import { describe, expect, it } from 'vitest';
import {
  KB_BUILT_IN_TEMPLATES,
  KB_TEMPLATE_CATEGORIES,
  kbTemplatePreviewHtml
} from '@cio/utils/constants/kb-page-templates';
import {
  buildKbTemplatePickerItems,
  countKbTemplatePickerItems,
  filterKbTemplatePickerItems
} from './kb-page-template-utils';
import type { KbPageTemplates } from './types';

const savedTemplate = {
  id: 'saved-1',
  title: '',
  plainText: 'Our   weekly  standup',
  content: '<p>Our weekly standup</p>',
  icon: '🧭',
  coverImageUrl: null
} as unknown as KbPageTemplates[number];

describe('buildKbTemplatePickerItems', () => {
  const items = buildKbTemplatePickerItems([savedTemplate], 'Untitled');

  it('lists every built-in template, then saved templates', () => {
    expect(items).toHaveLength(KB_BUILT_IN_TEMPLATES.length + 1);
    expect(items.at(-1)).toMatchObject({
      key: 'saved:saved-1',
      source: 'saved',
      category: 'saved',
      title: 'Untitled',
      description: 'Our weekly standup'
    });
  });

  it('gives built-in templates a cover thumbnail and their sub-page titles', () => {
    const apiGuide = items.find((item) => item.id === 'api_integration_guide');

    expect(apiGuide?.coverUrl).toContain('images.unsplash.com');
    expect(apiGuide?.subPageTitles).toEqual(['Authentication', 'Endpoints', 'Webhooks', 'Errors & rate limits']);
  });
});

describe('filterKbTemplatePickerItems', () => {
  const items = buildKbTemplatePickerItems([savedTemplate], 'Untitled');

  it('filters by category', () => {
    const team = filterKbTemplatePickerItems(items, 'team', '');

    expect(team.length).toBeGreaterThan(0);
    expect(team.every((item) => item.category === 'team')).toBe(true);
    expect(filterKbTemplatePickerItems(items, 'saved', '').map((item) => item.id)).toEqual(['saved-1']);
  });

  it('searches titles, descriptions and sub-page titles within the category', () => {
    expect(filterKbTemplatePickerItems(items, 'all', 'webhooks').map((item) => item.id)).toEqual([
      'api_integration_guide'
    ]);
    expect(filterKbTemplatePickerItems(items, 'all', 'STANDUP').map((item) => item.id)).toEqual(['saved-1']);
    expect(countKbTemplatePickerItems(items, 'training', 'webhooks')).toBe(0);
  });
});

describe('built-in catalogue', () => {
  it('previews the FAQ template with its accordion questions after the intro', () => {
    const faq = buildKbTemplatePickerItems([], 'Untitled').find((item) => item.id === 'product_faq')!;

    expect(faq.html).toContain('<h2>Account</h2>');
    expect(faq.html).toContain('▸ <strong>When am I charged?</strong>');
  });

  it('has at least 20 templates with unique ids, content and a template in every category', () => {
    const ids = KB_BUILT_IN_TEMPLATES.map((template) => template.id);

    expect(ids.length).toBeGreaterThanOrEqual(20);
    expect(new Set(ids).size).toBe(ids.length);
    expect(KB_BUILT_IN_TEMPLATES.every((template) => kbTemplatePreviewHtml(template).length > 200)).toBe(true);
    expect(KB_TEMPLATE_CATEGORIES.every((category) => ids.some((id) => getCategory(id) === category))).toBe(true);
  });
});

function getCategory(id: string) {
  return KB_BUILT_IN_TEMPLATES.find((template) => template.id === id)?.category;
}
