import type { TBlockType } from '@cio/utils/validation/block';
import type { TConvertKbPageCourseLessonPart } from '@cio/utils/validation/kb';

/** One block of the page being converted, with its written text when it has any. */
export interface KbPageCourseSourceBlock {
  id: string;
  type: TBlockType;
  content: string;
}

export interface KbPageCourseLessonDraft {
  id: string;
  title: string;
  parts: TConvertKbPageCourseLessonPart[];
  /** Types of the whole blocks the lesson copies, shown in the preview. */
  blockTypes: TBlockType[];
  previewText: string;
}

export interface KbPageCourseSectionDraft {
  id: string;
  title: string;
  lessons: KbPageCourseLessonDraft[];
}

export interface KbPageCourseStructureDraft {
  courseTitle: string;
  sections: KbPageCourseSectionDraft[];
  unsectionedLessons: KbPageCourseLessonDraft[];
}

interface Segment {
  level: number;
  title: string;
  parts: TConvertKbPageCourseLessonPart[];
  blockTypes: TBlockType[];
}

function createLessonId() {
  return crypto.randomUUID();
}

function htmlText(html: string) {
  if (typeof document === 'undefined') {
    return '';
  }

  const template = document.createElement('template');
  template.innerHTML = html;

  return (template.content.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Splits one Note's HTML at its H1–H4 headings. The text before the first heading belongs to whatever
 * segment is open; each heading opens a new segment.
 */
function splitNoteByHeadings(html: string): {
  leading: string;
  headed: { level: number; title: string; html: string }[];
} {
  if (typeof document === 'undefined') {
    return { leading: html, headed: [] };
  }

  const template = document.createElement('template');
  template.innerHTML = `<div data-page-root>${html}</div>`;
  const root = template.content.firstElementChild;
  let leading = '';
  const headed: { level: number; title: string; html: string }[] = [];

  for (const child of Array.from(root?.children ?? [])) {
    if (/^H[1-4]$/.test(child.tagName)) {
      headed.push({ level: Number(child.tagName.slice(1)), title: (child.textContent ?? '').trim(), html: '' });
      continue;
    }

    if (child.matches('[data-type="table-of-contents"]')) {
      continue;
    }

    const current = headed.at(-1);
    if (current) {
      current.html += child.outerHTML;
    } else {
      leading += child.outerHTML;
    }
  }

  return { leading, headed: headed.filter((entry) => entry.title) };
}

/**
 * Cuts the page into lesson-sized segments: Note headings start a segment, every other block joins the
 * segment it follows. Content before the first heading opens a segment named after the page.
 */
function buildSegments(blocks: KbPageCourseSourceBlock[], pageTitle: string): Segment[] {
  const segments: Segment[] = [];
  const openSegment = () => {
    const current = segments.at(-1);
    if (current) return current;

    const opened: Segment = { level: 0, title: pageTitle, parts: [], blockTypes: [] };
    segments.push(opened);

    return opened;
  };

  for (const block of blocks) {
    if (block.type !== 'note') {
      const segment = openSegment();
      segment.parts.push({ blockId: block.id });
      segment.blockTypes.push(block.type);
      continue;
    }

    const { leading, headed } = splitNoteByHeadings(block.content);
    if (htmlText(leading)) {
      openSegment().parts.push({ html: leading });
    }

    for (const entry of headed) {
      segments.push({
        level: entry.level,
        title: entry.title,
        parts: entry.html ? [{ html: entry.html }] : [],
        blockTypes: []
      });
    }
  }

  return segments;
}

function toLessonDraft(segment: Segment): KbPageCourseLessonDraft {
  const text = segment.parts
    .map((part) => ('html' in part ? htmlText(part.html) : ''))
    .join(' ')
    .trim();

  return {
    id: createLessonId(),
    title: segment.title,
    parts: segment.parts.length > 0 ? segment.parts : [{ html: '<p></p>' }],
    blockTypes: segment.blockTypes,
    previewText: text.length > 120 ? `${text.slice(0, 120)}…` : text
  };
}

export function buildKbPageCourseStructure(params: {
  kbPageTitle: string;
  blocks: KbPageCourseSourceBlock[];
  useSections: boolean;
  useTableOfContents: boolean;
}): KbPageCourseStructureDraft {
  const courseTitle = params.kbPageTitle.trim() || 'Untitled course';
  const segments = buildSegments(params.blocks, courseTitle);

  if (!params.useSections) {
    return { courseTitle, sections: [], unsectionedLessons: segments.map(toLessonDraft) };
  }

  const sectionLevel = params.useTableOfContents ? 2 : 1;
  const sections: KbPageCourseSectionDraft[] = [];
  const unsectionedLessons: KbPageCourseLessonDraft[] = [];

  for (const segment of segments) {
    const lesson = toLessonDraft(segment);
    const isSection = segment.level > 0 && segment.level <= sectionLevel;

    if (isSection) {
      sections.push({ id: createLessonId(), title: segment.title, lessons: [lesson] });
      continue;
    }

    const currentSection = sections.at(-1);
    if (currentSection) {
      currentSection.lessons.push(lesson);
    } else {
      unsectionedLessons.push(lesson);
    }
  }

  return { courseTitle, sections, unsectionedLessons };
}

export function flattenKbPageCourseLessons(structure: KbPageCourseStructureDraft) {
  return [...structure.unsectionedLessons, ...structure.sections.flatMap((section) => section.lessons)];
}

export function kbPageCourseStructureSummary(structure: KbPageCourseStructureDraft) {
  return {
    sectionCount: structure.sections.length,
    lessonCount: flattenKbPageCourseLessons(structure).length
  };
}
