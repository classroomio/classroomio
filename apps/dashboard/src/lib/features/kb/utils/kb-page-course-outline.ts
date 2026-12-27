import type { TConvertKbPageToCourse } from '@cio/utils/validation/kb';
import type { KbPageCourseOutlinePage } from './types';

/**
 * How a page tree becomes a course:
 * - the page itself becomes the course, and its own content (if any) the "overview" lesson;
 * - a sub-page with sub-pages of its own becomes a section: its own content is the section's first lesson, and every
 *   page below it follows as a lesson, depth-first, so deeper levels are flattened into that section;
 * - a sub-page without sub-pages becomes a lesson. These lessons follow the overview in a first section named after
 *   the page, so every lesson of a converted course sits in a section;
 * - pages without content become no lesson, siblings keep the tree's sort order, and leaving a page out leaves out
 *   everything below it.
 */

export const KB_PAGE_COURSE_ROOT_SECTION_KEY = 'root';

export interface KbPageCourseOutlineLesson {
  key: string;
  kbPageId: string;
  title: string;
  icon: string | null;
  depth: number;
  blockTypes: KbPageCourseOutlinePage['blockTypes'];
  hasContent: boolean;
  syncedFrom: string | null;
  /** Whether the lesson's checkbox also controls the pages below it. */
  controlsBranch: boolean;
  /** Ticked by the author, and not left out with a page above it. */
  selected: boolean;
  /** Becomes a lesson: selected and with content. */
  included: boolean;
}

export interface KbPageCourseOutlineSection {
  key: string;
  kbPageId: string | null;
  title: string;
  icon: string | null;
  included: boolean;
  lessons: KbPageCourseOutlineLesson[];
}

export interface KbPageCourseOutline {
  sections: KbPageCourseOutlineSection[];
}

interface OutlineOptions {
  root: KbPageCourseOutlinePage;
  pages: KbPageCourseOutlinePage[];
  /** Keys of the outline items the author unticked. */
  excludedKeys: ReadonlySet<string>;
  /** Titles the author typed, by item key. */
  titles?: Readonly<Record<string, string>>;
  overviewTitle: string;
}

/** The key of the lesson that holds a page's own content when the page also stands for a section or the course. */
export function kbPageOwnLessonKey(kbPageId: string) {
  return `own:${kbPageId}`;
}

export function kbPageCourseSectionTitleKey(sectionKey: string) {
  return `section:${sectionKey}`;
}

function groupChildren(pages: KbPageCourseOutlinePage[]) {
  const childrenByParent = new Map<string, KbPageCourseOutlinePage[]>();

  pages.forEach((page) => {
    if (!page.parentId) return;

    const siblings = childrenByParent.get(page.parentId) ?? [];
    siblings.push(page);
    childrenByParent.set(page.parentId, siblings);
  });

  childrenByParent.forEach((siblings) => siblings.sort((first, second) => first.sortOrder - second.sortOrder));

  return childrenByParent;
}

/** Builds the course outline for a page with sub-pages, or null when the page has none. */
export function buildKbPageCourseOutline(options: OutlineOptions): KbPageCourseOutline | null {
  const childrenByParent = groupChildren(options.pages);
  const topLevelPages = childrenByParent.get(options.root.id) ?? [];

  if (topLevelPages.length === 0) {
    return null;
  }

  const titleFor = (key: string, fallback: string) => options.titles?.[key] ?? fallback;

  const toLesson = (
    page: KbPageCourseOutlinePage,
    key: string,
    depth: number,
    parentIncluded: boolean,
    fallbackTitle = page.title
  ): KbPageCourseOutlineLesson => {
    const selected = parentIncluded && !options.excludedKeys.has(key);

    return {
      key,
      kbPageId: page.id,
      title: titleFor(key, fallbackTitle),
      icon: page.icon,
      depth,
      blockTypes: page.blockTypes,
      hasContent: page.hasContent,
      syncedFrom: page.syncedFrom,
      controlsBranch: key === page.id && childrenByParent.has(page.id),
      selected,
      included: selected && page.hasContent
    };
  };

  const flattenBelow = (
    parent: KbPageCourseOutlinePage,
    depth: number,
    parentIncluded: boolean
  ): KbPageCourseOutlineLesson[] =>
    (childrenByParent.get(parent.id) ?? []).flatMap((child) => {
      const childIncluded = parentIncluded && !options.excludedKeys.has(child.id);
      const lesson = toLesson(child, child.id, depth, parentIncluded);

      return [lesson, ...flattenBelow(child, depth + 1, childIncluded)];
    });

  const overview = options.root.hasContent
    ? [toLesson(options.root, kbPageOwnLessonKey(options.root.id), 0, true, options.overviewTitle)]
    : [];
  const leafLessons: KbPageCourseOutlineLesson[] = [];
  const pageSections: KbPageCourseOutlineSection[] = [];

  for (const page of topLevelPages) {
    if (!childrenByParent.has(page.id)) {
      leafLessons.push(toLesson(page, page.id, 0, true));
      continue;
    }

    const sectionIncluded = !options.excludedKeys.has(page.id);
    const ownLesson = page.hasContent ? [toLesson(page, kbPageOwnLessonKey(page.id), 0, sectionIncluded)] : [];
    const lessons = [...ownLesson, ...flattenBelow(page, 0, sectionIncluded)];

    pageSections.push({
      key: page.id,
      kbPageId: page.id,
      title: titleFor(kbPageCourseSectionTitleKey(page.id), page.title),
      icon: page.icon,
      included: sectionIncluded && lessons.some((lesson) => lesson.included),
      lessons
    });
  }

  const introLessons = [...overview, ...leafLessons];
  const introSection: KbPageCourseOutlineSection[] =
    introLessons.length > 0
      ? [
          {
            key: KB_PAGE_COURSE_ROOT_SECTION_KEY,
            kbPageId: null,
            title: titleFor(kbPageCourseSectionTitleKey(KB_PAGE_COURSE_ROOT_SECTION_KEY), options.root.title),
            icon: options.root.icon,
            included: introLessons.some((lesson) => lesson.included),
            lessons: introLessons
          }
        ]
      : [];

  return { sections: [...introSection, ...pageSections] };
}

export function kbPageCourseOutlineSummary(outline: KbPageCourseOutline) {
  const includedSections = outline.sections.filter((section) => section.included);
  const lessons = includedSections.flatMap((section) => section.lessons);

  return {
    sectionCount: includedSections.length,
    lessonCount: lessons.filter((lesson) => lesson.included).length
  };
}

/** Whether a ticked section or lesson has an empty title, which the course cannot be created with. */
export function kbPageCourseOutlineHasBlankTitle(outline: KbPageCourseOutline) {
  const includedSections = outline.sections.filter((section) => section.included);
  const lessons = includedSections.flatMap((section) => section.lessons);

  return (
    includedSections.some((section) => !section.title.trim()) ||
    lessons.some((lesson) => lesson.included && !lesson.title.trim())
  );
}

function toLessonPayload(lesson: KbPageCourseOutlineLesson) {
  return { title: lesson.title.trim(), parts: [{ kbPageId: lesson.kbPageId }] };
}

function toSectionPayload(section: KbPageCourseOutlineSection) {
  const lessons = section.lessons.filter((lesson) => lesson.included).map(toLessonPayload);

  return { title: section.title.trim(), lessons };
}

/** The convert request for the ticked part of the outline: each lesson copies every block of its page. */
export function kbPageCourseOutlineToPayload(
  outline: KbPageCourseOutline,
  courseTitle: string
): TConvertKbPageToCourse {
  return {
    courseTitle,
    sections: outline.sections.filter((section) => section.included).map(toSectionPayload),
    unsectionedLessons: []
  };
}
