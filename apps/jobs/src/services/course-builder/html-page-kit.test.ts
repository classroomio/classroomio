import { describe, expect, it } from 'vitest';

import { KIT_PAGE_FIXTURES } from '@cio/core/services/course-builder/html-page-kit-fixtures';
import { kitLessonPages } from '@cio/core/services/course-builder/html-page-kit-lessons';
import {
  compileHtmlPage,
  DEFAULT_PAGE_THEME,
  PAGE_MAX_BYTES,
  PageTooTallError,
  ZPageData,
  type TPageData
} from '@cio/core/services/course-builder/html-pages';

const refused = (data: unknown) => !ZPageData.safeParse(data).success;

describe('the visual kit pages', () => {
  it('builds each passing lesson as its kind, every word from the lesson or the labels, within the size and the frame', () => {
    for (const { lesson, data } of kitLessonPages()) {
      const compiled = compileHtmlPage(data, DEFAULT_PAGE_THEME);

      expect([lesson, ZPageData.safeParse(data).success]).toEqual([lesson, true]);
      expect(new TextEncoder().encode(compiled.html).length).toBeLessThan(PAGE_MAX_BYTES);
      expect(compiled.height).toBeLessThan(2000);
    }
  });

  it('opens a challenge on the worked example of its lesson, with goals the formula reaches', () => {
    const L002 = kitLessonPages().find((page) => page.lesson === 'L002')!.data as Extract<
      TPageData,
      { kind: 'challenge' }
    >;

    expect(L002.example).toEqual({ inputs: { actitudinal: 160, correctas: 60, incorrectas: 18 }, result: 1339.75 });
    expect(L002.goals.map((goal) => [goal.changed, goal.total])).toEqual([
      [['actitudinal'], 1389.75],
      [['correctas'], 1439.75],
      [['incorrectas'], 1328.5]
    ]);
    expect(L002.numbers).toEqual({ decimal: '.', group: ',', decimals: 2 });
  });

  it('refuses a challenge whose formula does not reproduce its example or whose goal is not its total', () => {
    const page = KIT_PAGE_FIXTURES.challenge.small;

    expect(refused(page)).toBe(false);
    expect(refused({ ...page, example: { ...page.example, result: page.example.result + 1 } })).toBe(true);
    expect(
      refused({ ...page, goals: page.goals.map((goal, index) => (index ? goal : { ...goal, total: goal.total + 1 })) })
    ).toBe(true);
    expect(
      refused({ ...page, goals: page.goals.map((goal) => ({ ...goal, inputs: { ...goal.inputs, seats: 99 } })) })
    ).toBe(true);
    expect(refused({ ...page, goals: page.goals.slice(0, 1) })).toBe(true);
    expect(refused({ ...page, terms: [{ ...page.terms[0], program: ['$seats', '*'] }] })).toBe(true);
    expect(refused({ ...page, terms: [{ ...page.terms[0], program: ['$nobody', 2, '*'] }] })).toBe(true);
  });

  it('refuses a try-it page with one condition or a case naming a choice of no condition', () => {
    const page = KIT_PAGE_FIXTURES.tryit.small;

    expect(refused(page)).toBe(false);
    expect(
      refused({
        ...page,
        conditions: page.conditions.slice(0, 1),
        cases: page.cases.map((entry) => ({ ...entry, when: entry.when.slice(0, 1) }))
      })
    ).toBe(true);
    expect(refused({ ...page, cases: [{ id: 'k9', when: ['c2o1', 'c1o1'], then: 'Swapped.' }] })).toBe(true);
    expect(refused({ ...page, cases: [{ id: 'k9', when: [null, null], then: 'Always.' }] })).toBe(true);
  });

  it('refuses a parts page whose part comes before its parent, and labels without their placeholders', () => {
    const page = KIT_PAGE_FIXTURES.parts.small;

    expect(refused(page)).toBe(false);
    expect(refused({ ...page, parts: [...page.parts].reverse() })).toBe(true);
    expect(refused({ ...page, labels: { ...page.labels, step: 'Part' } })).toBe(true);
    expect(
      refused({
        ...KIT_PAGE_FIXTURES.challenge.small,
        labels: { ...KIT_PAGE_FIXTURES.challenge.small.labels, goalTwo: 'Change {input}' }
      })
    ).toBe(true);
  });

  it('does not build a kit page taller than its frame, which has no fold', () => {
    const page = KIT_PAGE_FIXTURES.tryit.large;
    const tall = { ...page, cases: [...page.cases, ...page.cases.map((entry) => ({ ...entry, id: `${entry.id}b` }))] };

    expect(() => compileHtmlPage(page, DEFAULT_PAGE_THEME)).not.toThrow();
    expect(() => compileHtmlPage(tall, DEFAULT_PAGE_THEME)).toThrow(PageTooTallError);
  });
});
