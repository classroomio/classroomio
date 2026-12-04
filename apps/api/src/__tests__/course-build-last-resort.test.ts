import { describe, expect, it } from 'vitest';

import {
  discoveryStopReason,
  buildOutlineDraft,
  isCourseBasis,
  lastResortReasonOf,
  OUTLINE_MARKER
} from '@cio/core/services/course-builder/last-resort';

describe('course build last resort', () => {
  it('makes an outline whose lessons hold prompts and no product claims', () => {
    const draft = buildOutlineDraft({ productName: 'Acme <Pro>', locale: 'en' });

    expect(draft.course.title).toBe('Getting started with Acme <Pro>');
    expect(draft.course.description).toBe(`${OUTLINE_MARKER}.`);
    expect(draft.sections).toHaveLength(3);
    expect(draft.lessons).toHaveLength(6);
    for (const language of draft.lessonLanguages) {
      expect(language.content).toContain(OUTLINE_MARKER);
      expect(language.content).not.toMatch(/<script|<img/);
    }
  });

  it('adds the homepage description only when it is given, on one line and capped', () => {
    const long = `Acme runs\n\n${'x'.repeat(500)}`;

    const draft = buildOutlineDraft({ productName: 'Acme', locale: 'en', homepageDescription: long });

    expect(draft.course.description.startsWith(`${OUTLINE_MARKER}. Acme runs x`)).toBe(true);
    expect(draft.course.description.length).toBeLessThanOrEqual(OUTLINE_MARKER.length + 2 + 300);
  });

  it('writes the outline in the course language, product name and all', () => {
    const draft = buildOutlineDraft({ productName: 'Acme', locale: 'fr' });

    expect(draft.course.title).toBe('Bien démarrer avec Acme');
    expect(draft.course.description).toBe('Plan provisoire : ajoutez votre contenu.');
    expect(draft.lessonLanguages.every((language) => language.locale === 'fr')).toBe(true);
    for (const language of draft.lessonLanguages) expect(language.content).not.toContain(OUTLINE_MARKER);
  });

  it('writes a Japanese outline in Japanese', () => {
    const draft = buildOutlineDraft({ productName: 'Acme', locale: 'ja' });

    expect(draft.course.locale).toBe('ja');
    expect(draft.course.title).toBe('Acme を始めよう');
    expect(draft.lessonLanguages.every((language) => language.locale === 'ja')).toBe(true);
  });

  it('keeps a product name with replacement patterns as written', () => {
    const draft = buildOutlineDraft({ productName: 'Studio $&', locale: 'en' });

    expect(draft.course.title).toContain('Studio $&');
    expect(draft.course.title).not.toContain('{product}');
  });

  it('has the same outline shape in every course language', () => {
    for (const locale of ['en', 'hi', 'fr', 'pt', 'de', 'vi', 'ru', 'es', 'pl', 'da', 'tr', 'it']) {
      const draft = buildOutlineDraft({ productName: 'Acme', locale });

      expect(draft.course.locale).toBe(locale);
      expect(draft.lessons).toHaveLength(6);
      expect(draft.course.title).toContain('Acme');
      expect(JSON.stringify(draft)).not.toContain('{product}');
    }
  });

  it('falls back to English for a locale ClassroomIO has no course language for', () => {
    expect(buildOutlineDraft({ productName: 'Acme', locale: 'sw' }).course.locale).toBe('en');
  });

  it('maps gate stops to the reason shown to the person', () => {
    expect(lastResortReasonOf('ai-input-disallowed')).toBe('refuses-ai-input');
    expect(lastResortReasonOf('login-only')).toBe('login-only');
    expect(lastResortReasonOf('all-sources-blocked')).toBe('all-sources-blocked');
    expect(lastResortReasonOf('no-sources')).toBe('no-sources');
    expect(lastResortReasonOf('too-few-words')).toBe('empty');
    expect(lastResortReasonOf(undefined)).toBe('empty');
  });

  it('tells a site that blocks or refuses us from one with nothing to read', () => {
    expect(discoveryStopReason([{ reason: 'ai-input-disallowed' }, { reason: 'blocked' }])).toBe('refuses-ai-input');
    expect(discoveryStopReason([{ reason: 'blocked' }, { reason: 'not-found' }])).toBe('all-sources-blocked');
    expect(discoveryStopReason([{ reason: 'robots-disallowed' }])).toBe('all-sources-blocked');
    expect(discoveryStopReason([{ reason: 'not-found' }, { reason: 'unreachable' }])).toBe('no-sources');
  });

  it('knows which stored bases the dashboard can show', () => {
    expect(isCourseBasis('product')).toBe(true);
    expect(isCourseBasis('anything')).toBe(false);
  });
});
