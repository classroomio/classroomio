import { describe, expect, it } from 'vitest';
import {
  buildKbPageCourseOutline,
  kbPageCourseOutlineHasBlankTitle,
  kbPageCourseOutlineSummary,
  kbPageCourseOutlineToPayload,
  kbPageCourseSectionTitleKey,
  kbPageOwnLessonKey,
  KB_PAGE_COURSE_ROOT_SECTION_KEY
} from './kb-page-course-outline';
import type { KbPageCourseOutlinePage } from './types';

function makePage(id: string, overrides: Partial<KbPageCourseOutlinePage> = {}): KbPageCourseOutlinePage {
  return {
    id,
    parentId: 'root',
    title: id,
    icon: null,
    sortOrder: 0,
    hasContent: true,
    blockTypes: ['note'],
    syncedFrom: null,
    ...overrides
  };
}

const root = makePage('root', { parentId: null, title: 'Help center' });

function outlineFor(pages: KbPageCourseOutlinePage[], excluded: string[] = [], rootPage = root) {
  return buildKbPageCourseOutline({
    root: rootPage,
    pages,
    excludedKeys: new Set(excluded),
    overviewTitle: 'Overview'
  });
}

function lessonTitles(lessons: { title: string; included: boolean }[]) {
  return lessons.filter((lesson) => lesson.included).map((lesson) => lesson.title);
}

describe('buildKbPageCourseOutline', () => {
  it('returns null for a page without sub-pages', () => {
    expect(outlineFor([])).toBeNull();
  });

  it('puts leaf sub-pages after the overview in one section named after the page, in sort order', () => {
    const outline = outlineFor([
      makePage('b', { sortOrder: 2 }),
      makePage('a', { sortOrder: 1 }),
      makePage('c', { sortOrder: 3 })
    ])!;

    expect(outline.sections.map((section) => section.title)).toEqual(['Help center']);
    expect(lessonTitles(outline.sections[0].lessons)).toEqual(['Overview', 'a', 'b', 'c']);
    expect(outline.sections[0].lessons[0].kbPageId).toBe('root');
  });

  it('skips the overview when the page has no content of its own', () => {
    const outline = outlineFor([makePage('a')], [], { ...root, hasContent: false })!;

    expect(lessonTitles(outline.sections[0].lessons)).toEqual(['a']);
  });

  it('turns sub-pages with children into sections and gathers leaves into a section named after the page', () => {
    const outline = outlineFor([
      makePage('intro', { sortOrder: 0 }),
      makePage('guides', { sortOrder: 1, hasContent: false }),
      makePage('install', { parentId: 'guides', sortOrder: 0 }),
      makePage('configure', { parentId: 'guides', sortOrder: 1 })
    ])!;

    expect(outline.sections.map((section) => section.title)).toEqual(['Help center', 'guides']);
    expect(outline.sections[0].key).toBe(KB_PAGE_COURSE_ROOT_SECTION_KEY);
    expect(lessonTitles(outline.sections[0].lessons)).toEqual(['Overview', 'intro']);
    expect(lessonTitles(outline.sections[1].lessons)).toEqual(['install', 'configure']);
  });

  it("puts a section page's own content first in its section", () => {
    const outline = outlineFor([makePage('guides'), makePage('install', { parentId: 'guides' })])!;
    const section = outline.sections.find((entry) => entry.key === 'guides')!;

    expect(section.lessons.map((lesson) => lesson.key)).toEqual([kbPageOwnLessonKey('guides'), 'install']);
  });

  it('flattens deeper levels depth-first into the section', () => {
    const outline = outlineFor([
      makePage('guides', { hasContent: false }),
      makePage('install', { parentId: 'guides', sortOrder: 0 }),
      makePage('mac', { parentId: 'install', sortOrder: 0 }),
      makePage('linux', { parentId: 'install', sortOrder: 1 }),
      makePage('deep', { parentId: 'linux' }),
      makePage('configure', { parentId: 'guides', sortOrder: 1 })
    ])!;
    const section = outline.sections.find((entry) => entry.key === 'guides')!;

    expect(section.lessons.map((lesson) => [lesson.title, lesson.depth])).toEqual([
      ['install', 0],
      ['mac', 1],
      ['linux', 1],
      ['deep', 2],
      ['configure', 0]
    ]);
  });

  it('leaves empty pages out but keeps their sub-pages', () => {
    const outline = outlineFor([
      makePage('guides', { hasContent: false }),
      makePage('folder', { parentId: 'guides', hasContent: false }),
      makePage('install', { parentId: 'folder' }),
      makePage('blank', { hasContent: false })
    ])!;

    expect(lessonTitles(outline.sections[0].lessons)).toEqual(['Overview']);
    expect(lessonTitles(outline.sections[1].lessons)).toEqual(['install']);
  });

  it('leaves out an unticked page and everything below it', () => {
    const pages = [
      makePage('guides', { hasContent: false }),
      makePage('install', { parentId: 'guides' }),
      makePage('mac', { parentId: 'install' }),
      makePage('configure', { parentId: 'guides' })
    ];

    const withoutInstall = outlineFor(pages, ['install'])!;
    expect(lessonTitles(withoutInstall.sections[1].lessons)).toEqual(['configure']);

    const withoutSection = outlineFor(pages, ['guides'])!;
    expect(withoutSection.sections[1].included).toBe(false);
    expect(kbPageCourseOutlineSummary(withoutSection)).toEqual({ sectionCount: 1, lessonCount: 1 });
  });

  it('leaves out the branch below an unticked empty page', () => {
    const outline = outlineFor(
      [
        makePage('guides', { hasContent: false }),
        makePage('folder', { parentId: 'guides', hasContent: false }),
        makePage('install', { parentId: 'folder' }),
        makePage('configure', { parentId: 'guides' })
      ],
      ['folder']
    )!;
    const folder = outline.sections[1].lessons.find((lesson) => lesson.key === 'folder')!;

    expect(folder.controlsBranch).toBe(true);
    expect(folder.selected).toBe(false);
    expect(lessonTitles(outline.sections[1].lessons)).toEqual(['configure']);
  });

  it("keeps a section when only its page's own lesson is unticked", () => {
    const outline = outlineFor(
      [makePage('guides'), makePage('install', { parentId: 'guides' })],
      [kbPageOwnLessonKey('guides')]
    )!;
    const section = outline.sections.find((entry) => entry.key === 'guides')!;

    expect(section.included).toBe(true);
    expect(lessonTitles(section.lessons)).toEqual(['install']);
  });

  it('opens with the section pages when the page has no content and no leaf sub-pages', () => {
    const outline = outlineFor([makePage('guides'), makePage('install', { parentId: 'guides' })], [], {
      ...root,
      hasContent: false
    })!;

    expect(outline.sections.map((section) => section.key)).toEqual(['guides']);
  });

  it('applies titles the author typed', () => {
    const outline = buildKbPageCourseOutline({
      root,
      pages: [makePage('guides'), makePage('install', { parentId: 'guides' })],
      excludedKeys: new Set(),
      titles: { install: 'Installing', [kbPageCourseSectionTitleKey('guides')]: 'Guides' },
      overviewTitle: 'Overview'
    })!;

    expect(outline.sections.map((section) => section.title)).toEqual(['Help center', 'Guides']);
    expect(outline.sections[1].lessons[1].title).toBe('Installing');
  });
});

describe('kbPageCourseOutlineToPayload', () => {
  it('sends only ticked sections and lessons, each copying its whole page', () => {
    const outline = outlineFor(
      [
        makePage('intro'),
        makePage('guides', { hasContent: false }),
        makePage('install', { parentId: 'guides' }),
        makePage('legacy', { hasContent: false }),
        makePage('old', { parentId: 'legacy' })
      ],
      ['legacy']
    )!;

    expect(kbPageCourseOutlineToPayload(outline, 'My course')).toEqual({
      courseTitle: 'My course',
      sections: [
        {
          title: 'Help center',
          lessons: [
            { title: 'Overview', parts: [{ kbPageId: 'root' }] },
            { title: 'intro', parts: [{ kbPageId: 'intro' }] }
          ]
        },
        { title: 'guides', lessons: [{ title: 'install', parts: [{ kbPageId: 'install' }] }] }
      ],
      unsectionedLessons: []
    });
  });

  it('flags a ticked item with a blank title', () => {
    const outline = buildKbPageCourseOutline({
      root,
      pages: [makePage('a')],
      excludedKeys: new Set(),
      titles: { a: '  ' },
      overviewTitle: 'Overview'
    })!;

    expect(kbPageCourseOutlineHasBlankTitle(outline)).toBe(true);
  });
});
