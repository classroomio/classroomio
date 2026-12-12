import { describe, expect, it } from 'vitest';
import type { SiteFieldDescriptor } from '@cio/ui/custom/site-builder';
import {
  createDefaultItem,
  formatLayoutRatio,
  getByPath,
  getFieldsByGroup,
  hasBreakpointOverride,
  isFieldVisible,
  resolveResponsiveValue,
  sanitizeRichTextHtml
} from './inspector-utils';

const baseField: SiteFieldDescriptor = { key: 'speed', label: 'site.block.logo-strip.speed', control: 'select' };

describe('getByPath', () => {
  it('reads nested objects and array indexes', () => {
    const props = { query: { source: 'tag' }, items: [{ title: 'First' }, { title: 'Second' }] };

    expect(getByPath(props, 'query.source')).toBe('tag');
    expect(getByPath(props, 'items.1.title')).toBe('Second');
  });

  it('returns undefined when a segment is missing', () => {
    expect(getByPath({ query: {} }, 'query.source')).toBeUndefined();
    expect(getByPath(undefined, 'query')).toBeUndefined();
    expect(getByPath({ title: 'x' }, 'title.length.deep')).toBeUndefined();
  });
});

describe('isFieldVisible', () => {
  const field: SiteFieldDescriptor = { ...baseField, showWhen: { key: 'marquee', equals: true } };

  it('shows fields without a showWhen rule', () => {
    expect(isFieldVisible(baseField, {})).toBe(true);
  });

  it('compares the sibling value strictly', () => {
    expect(isFieldVisible(field, { marquee: true })).toBe(true);
    expect(isFieldVisible(field, { marquee: false })).toBe(false);
    expect(isFieldVisible(field, {})).toBe(false);
  });

  it('reads dotted showWhen keys', () => {
    const nested: SiteFieldDescriptor = { ...baseField, showWhen: { key: 'query.source', equals: 'tag' } };

    expect(isFieldVisible(nested, { query: { source: 'tag' } })).toBe(true);
    expect(isFieldVisible(nested, { query: { source: 'all' } })).toBe(false);
  });
});

describe('getFieldsByGroup', () => {
  it('treats a missing group as content', () => {
    const content: SiteFieldDescriptor = { ...baseField, key: 'title' };
    const style: SiteFieldDescriptor = { ...baseField, key: 'align', group: 'style' };

    expect(getFieldsByGroup([content, style], 'content')).toEqual([content]);
    expect(getFieldsByGroup([content, style], 'style')).toEqual([style]);
    expect(getFieldsByGroup([content, style], 'advanced')).toEqual([]);
  });
});

describe('createDefaultItem', () => {
  it('creates an id and a starting value per control', () => {
    const fields: SiteFieldDescriptor[] = [
      { key: 'name', label: 'x', control: 'text' },
      { key: 'highlight', label: 'x', control: 'toggle' },
      { key: 'features', label: 'x', control: 'string-list' },
      { key: 'type', label: 'x', control: 'select', options: [{ value: 'text', label: 'x' }] },
      { key: 'image', label: 'x', control: 'image' }
    ];
    const item = createDefaultItem(fields);

    expect(item.id).toMatch(/^[a-z0-9]{12}$/);
    expect(item).toMatchObject({ name: '', highlight: false, features: [], type: 'text' });
    expect('image' in item).toBe(false);
  });

  it('gives each item a different id', () => {
    expect(createDefaultItem([]).id).not.toBe(createDefaultItem([]).id);
  });
});

describe('responsive values', () => {
  it('cascades mobile to tablet to desktop', () => {
    expect(resolveResponsiveValue({ desktop: 'md' }, 'mobile')).toBe('md');
    expect(resolveResponsiveValue({ desktop: 'md', tablet: 'sm' }, 'mobile')).toBe('sm');
    expect(resolveResponsiveValue({ desktop: 'md', tablet: 'sm', mobile: 'none' }, 'mobile')).toBe('none');
    expect(resolveResponsiveValue(undefined, 'tablet')).toBeUndefined();
  });

  it('reports overrides for non-desktop breakpoints only', () => {
    expect(hasBreakpointOverride({ desktop: 'md', tablet: 'sm' }, 'tablet')).toBe(true);
    expect(hasBreakpointOverride({ desktop: 'md', tablet: 'sm' }, 'mobile')).toBe(false);
    expect(hasBreakpointOverride({ desktop: 'md' }, 'desktop')).toBe(false);
  });
});

describe('formatLayoutRatio', () => {
  it('turns fr tracks into a ratio', () => {
    expect(formatLayoutRatio('1fr 2fr')).toBe('1:2');
  });
});

describe('sanitizeRichTextHtml', () => {
  it('maps browser tags to the stored ones', () => {
    expect(sanitizeRichTextHtml('<div><b>Bold</b> and <i>italic</i></div>')).toBe(
      '<p><strong>Bold</strong> and <em>italic</em></p>'
    );
  });

  it('unwraps unknown tags and drops attributes', () => {
    expect(sanitizeRichTextHtml('<p><span style="color:red">Hi</span></p>')).toBe('<p>Hi</p>');
  });

  it('keeps safe links and removes unsafe ones', () => {
    expect(sanitizeRichTextHtml('<p><a href="https://a.test">ok</a></p>')).toBe(
      '<p><a href="https://a.test" rel="noopener noreferrer">ok</a></p>'
    );
    expect(sanitizeRichTextHtml('<p><a href="javascript:alert(1)">bad</a></p>')).toBe('<p>bad</p>');
  });

  it('wraps bare text and returns an empty string for empty content', () => {
    expect(sanitizeRichTextHtml('plain text')).toBe('<p>plain text</p>');
    expect(sanitizeRichTextHtml('<p><br></p>')).toBe('');
  });

  it('keeps lists and closes unbalanced tags', () => {
    expect(sanitizeRichTextHtml('<ul><li>One</li><li>Two')).toBe('<ul><li>One</li><li>Two</li></ul>');
  });
});
