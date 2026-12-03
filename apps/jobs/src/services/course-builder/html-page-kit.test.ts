import { describe, expect, it } from 'vitest';

import { visualPageKind } from '@cio/course-builder';
import { VISUAL_LESSONS } from '@cio/course-builder/visual-lessons';
import {
  courseBuilderBlockCatalogue,
  ENGLISH_PACKAGE_LABELS,
  toCourseImportDraft,
  type LearningPackage
} from '@cio/core/services/course-builder/export';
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
  it('is exported as a page named by its lesson, one of each kind', () => {
    const page = courseBuilderBlockCatalogue().find((entry) => entry.type === 'html')!;
    if (page.by !== 'page' || !page.pages.visual) throw new Error('html builds the visual kit');
    const build = page.pages.visual;
    const citation = {
      pageUrl: 'https://acme.com/docs/pricing',
      blockIds: ['b1'],
      contentHash: 'hash',
      fetchedAt: '2026-12-01T00:00:00.000Z'
    };
    const visuals = ['L154', 'L114', 'L020'].map((id) => {
      const entry = VISUAL_LESSONS.find((lesson) => lesson.id === id)!;
      return { type: 'block' as const, blockType: 'html', input: build(entry.visual!, entry)!, citations: [citation] };
    });
    const pkg: LearningPackage = {
      version: '1.0',
      labels: ENGLISH_PACKAGE_LABELS,
      locale: 'en',
      courses: [
        {
          key: 'kit',
          title: 'The kit',
          description: 'Rules, prices and parts.',
          audience: 'Admins',
          outcomes: ['Use the kit'],
          sections: [
            {
              key: 's1',
              title: 'Visuals',
              lessons: [
                {
                  key: 'l1',
                  title: 'Rules, prices and parts',
                  sourceUrls: [citation.pageUrl],
                  blocks: [{ type: 'text', html: '<p>Before.</p>', citations: [citation] }, ...visuals]
                }
              ],
              check: []
            }
          ],
          finalQuiz: [],
          practiceTasks: []
        }
      ]
    };

    const draft = toCourseImportDraft(pkg, 'kit');
    const pages = draft.lessons.flatMap((lesson) => lesson.blocks ?? []).filter((block) => 'page' in block);

    expect(draft.warnings).toEqual([]);
    expect(pages.map((block) => ('page' in block ? block.page.name : null))).toEqual([
      'Rules, prices and parts',
      'Rules, prices and parts',
      'Rules, prices and parts'
    ]);
  });

  it('is built by the html catalogue entry from each passing visual of the test set, as its kind', () => {
    const page = courseBuilderBlockCatalogue().find((entry) => entry.type === 'html')!;
    if (page.by !== 'page' || !page.pages.visual) throw new Error('html builds the visual kit');
    const build = page.pages.visual;

    for (const entry of VISUAL_LESSONS.filter((lesson) => !lesson.excluded)) {
      const input = build(entry.visual!, { text: entry.text, locale: entry.locale });

      expect([entry.id, input?.kind]).toEqual([entry.id, visualPageKind(entry.visual!)]);
      expect([entry.id, page.validate(input!)]).toEqual([entry.id, []]);
    }
  });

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
    expect(
      refused({
        ...page,
        goals: [
          ...page.goals.slice(1),
          { id: 'g9', inputs: { seats: 10, hours: 0, support: 1 }, changed: ['seats', 'hours'], total: 170 }
        ]
      })
    ).toBe(true);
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
