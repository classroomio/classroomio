import {
  isTextBearing,
  textHtml,
  type Citation,
  type LessonBlock,
  type PackageCourse,
  type PackageLesson
} from '../package/schema';
import { lessonTarget, type BlockLookup, type CheckIssue, type SourceBlock } from './types';

export interface CodeCheckContext {
  blocks: BlockLookup;
  /** Every URL a lesson may link to or embed: the pages read and the videos verified for this build. */
  allowedUrls: ReadonlySet<string>;
  /**
   * Product names from the page cards. When given, every name a lesson sets in bold or quotes must be one of them or
   * appear in the blocks the lesson cites.
   */
  glossary?: ReadonlySet<string>;
  /** Titles of the build's other courses. A lesson never refers to another course. */
  otherCourseTitles: string[];
}

/** The URL without its fragment, and without a trailing slash on its path; the query is kept as written. */
export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    parsed.pathname = parsed.pathname.replace(/\/$/, '');

    return parsed.href;
  } catch {
    return url;
  }
}

/** Whether a corpus block sits on the page a citation names. */
export function sitsOnPage(block: SourceBlock, pageUrl: string): boolean {
  const page = normalizeUrl(pageUrl);

  return (block.pageUrls ?? [block.pageUrl]).some((url) => normalizeUrl(url) === page);
}

/** Why the page a citation names cannot teach the block, when that page excludes it. */
function excludedAs(block: SourceBlock, pageUrl: string): string | null {
  const page = normalizeUrl(pageUrl);
  for (const [url, reason] of Object.entries(block.excludedByUrl)) {
    if (normalizeUrl(url) === page) return reason;
  }

  return null;
}

function lessonCitations(lesson: PackageLesson): Citation[] {
  return lesson.blocks.flatMap((block) => {
    if (block.type === 'block')
      return [
        ...block.citations,
        ...(block.itemCitations ?? []).flat(),
        ...(block.images ?? []).map((image) => image.citation)
      ];
    if (isTextBearing(block)) return block.citations;
    if (block.type === 'image') return [block.citation];

    return block.citation ? [block.citation] : [];
  });
}

function lessonHtml(lesson: PackageLesson): string {
  return lesson.blocks.map((block) => (isTextBearing(block) ? textHtml(block) : '')).join('\n');
}

const HREF_ATTRIBUTE = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const ANCHOR = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;

/** The `href` of an anchor from the text of its attributes, however it is quoted and spaced; null when it has none. */
function hrefOf(attributes: string): string | null {
  const match = attributes.match(HREF_ATTRIBUTE);

  return match ? (match[1] ?? match[2] ?? match[3]) : null;
}

function linksIn(lesson: PackageLesson): string[] {
  const hrefs = [...lessonHtml(lesson).matchAll(ANCHOR)].flatMap((match) => {
    const href = hrefOf(match[1]);
    if (!href || href.startsWith('#')) return [];

    return [href.startsWith('//') ? `https:${href}` : href];
  });
  const videos = lesson.blocks.flatMap((block) => (block.type === 'video' ? [block.url] : []));

  return [...hrefs, ...videos];
}

function emphasisedNames(lesson: PackageLesson): string[] {
  const html = lessonHtml(lesson);
  const bold = [...html.matchAll(/<(?:strong|b)>([^<]{1,60})<\/(?:strong|b)>/gi)].map((match) => match[1]);
  const quoted = [...html.replace(/<[^>]+>/g, ' ').matchAll(/[“"]([^”"]{1,60})[”"]/g)].map((match) => match[1]);

  return [...bold, ...quoted].map((name) => name.trim().replace(/[.:,]$/, '')).filter(Boolean);
}

function citedText(lesson: PackageLesson, blocks: BlockLookup): string {
  return lessonCitations(lesson)
    .flatMap((citation) => citation.blockIds.map((id) => blocks.get(id)?.text ?? ''))
    .join('\n')
    .toLowerCase();
}

/** The checks of one lesson that need no model: links and videos, citations, product names, other courses. */
export function lessonCodeChecks(lesson: PackageLesson, context: CodeCheckContext): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const allowed = new Set([...context.allowedUrls].map(normalizeUrl));
  const glossary = context.glossary ? new Set([...context.glossary].map((name) => name.toLowerCase())) : null;

  const target = lessonTarget(lesson.key);
  const text = lessonHtml(lesson)
    .replace(/<[^>]+>/g, ' ')
    .toLowerCase();

  for (const url of linksIn(lesson)) {
    if (!allowed.has(normalizeUrl(url)))
      issues.push({ target, kind: 'unknown-link', reason: `links to ${url}, which was not read or verified` });
  }

  for (const citation of lessonCitations(lesson)) {
    for (const id of citation.blockIds) {
      const block = context.blocks.get(id);
      const excluded = block ? excludedAs(block, citation.pageUrl) : null;
      if (!block)
        issues.push({ target, kind: 'missing-block', reason: `cites block ${id}, which is not in the corpus` });
      else if (excluded)
        issues.push({
          target,
          kind: 'excluded-citation',
          reason: `cites ${citation.pageUrl}, excluded as ${excluded}`
        });
      else if (!sitsOnPage(block, citation.pageUrl))
        issues.push({
          target,
          kind: 'missing-block',
          reason: `cites block ${id} on ${citation.pageUrl}, which does not hold it`
        });
    }
  }

  if (glossary) {
    const cited = citedText(lesson, context.blocks);
    for (const name of emphasisedNames(lesson)) {
      if (!glossary.has(name.toLowerCase()) && !cited.includes(name.toLowerCase()))
        issues.push({
          target,
          kind: 'unknown-name',
          reason: `names "${name}", which neither the glossary nor the cited text uses`
        });
    }
  }

  for (const title of context.otherCourseTitles) {
    if (title.trim() && text.includes(title.toLowerCase()))
      issues.push({ target, kind: 'other-course', reason: `mentions the course "${title}"` });
  }

  return [...new Map(issues.map((issue) => [`${issue.target}|${issue.kind}|${issue.reason}`, issue])).values()];
}

/** The code checks of every lesson of a course. */
export function codeChecks(course: PackageCourse, context: CodeCheckContext): CheckIssue[] {
  return course.sections.flatMap((section) => section.lessons.flatMap((lesson) => lessonCodeChecks(lesson, context)));
}

/** The lesson with every link to a page that was not read or verified turned into its plain text. */
export function withoutUnreadLinks(lesson: PackageLesson, allowedUrls: ReadonlySet<string>): PackageLesson {
  const allowed = new Set([...allowedUrls].map(normalizeUrl));
  const unlink = (html: string) =>
    html.replace(ANCHOR, (anchor, attributes: string, text: string) => {
      const href = hrefOf(attributes);
      if (!href || href.startsWith('#')) return anchor;

      return !allowed.has(normalizeUrl(href.startsWith('//') ? `https:${href}` : href)) ? text : anchor;
    });

  return {
    ...lesson,
    blocks: lesson.blocks.map((block) =>
      block.type === 'text' || block.type === 'callout' ? { ...block, html: unlink(block.html) } : block
    )
  };
}

/** The lesson without the videos that were not verified. */
export function withoutUnverifiedVideos(lesson: PackageLesson, allowedUrls: ReadonlySet<string>): PackageLesson {
  const allowed = new Set([...allowedUrls].map(normalizeUrl));

  return {
    ...lesson,
    blocks: lesson.blocks.filter((block) => block.type !== 'video' || allowed.has(normalizeUrl(block.url)))
  };
}

export interface CleanedLesson {
  lesson: PackageLesson;
  /** For each block of the cleaned lesson, its position in the lesson before. */
  keptFrom: number[];
}

/**
 * The lesson with citations of blocks that are not in the corpus, sit on excluded pages or are not on the page the
 * citation names taken out, from blocks and from each item of a catalogued block, whose items keep their places. A text
 * block, an image, an image shown on a catalogued block's item, or a catalogued block left with no valid citation is
 * taken out; a callout and a video keep their place without one. `keptFrom` maps the blocks kept to where they were.
 */
export function cleanCitations(lesson: PackageLesson, blocks: BlockLookup): CleanedLesson {
  const kept = (citations: Citation[]) =>
    citations
      .map((citation) => ({
        ...citation,
        blockIds: citation.blockIds.filter((id) => {
          const block = blocks.get(id);

          return !!block && !excludedAs(block, citation.pageUrl) && sitsOnPage(block, citation.pageUrl);
        })
      }))
      .filter((citation) => citation.blockIds.length);

  const cleanedBlock = (block: LessonBlock): LessonBlock | null => {
    if (block.type === 'callout') return { ...block, citations: kept(block.citations) };
    if (block.type === 'text') {
      const citations = kept(block.citations);

      return citations.length ? { ...block, citations } : null;
    }
    if (block.type === 'block') {
      const citations = kept(block.citations);
      if (!citations.length) return null;

      const itemCitations = block.itemCitations?.map(kept);
      const images = (block.images ?? []).flatMap((image) => {
        const [citation] = kept([image.citation]);

        return citation ? [{ ...image, citation }] : [];
      });

      return { ...block, citations, ...(itemCitations && { itemCitations }), ...(block.images && { images }) };
    }
    if (block.type === 'image') {
      const [citation] = kept([block.citation]);

      return citation ? { ...block, citation } : null;
    }

    return { ...block, citation: block.citation ? (kept([block.citation])[0] ?? null) : null };
  };

  const cleaned = lesson.blocks.map(cleanedBlock);
  const keptFrom = cleaned.flatMap((block, index) => (block ? [index] : []));

  return { lesson: { ...lesson, blocks: keptFrom.map((index) => cleaned[index]!) }, keptFrom };
}

/** The lesson as `cleanCitations` leaves it. */
export function withoutBadCitations(lesson: PackageLesson, blocks: BlockLookup): PackageLesson {
  return cleanCitations(lesson, blocks).lesson;
}
