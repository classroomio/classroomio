import { rungOf } from '../corpus/rung';
import type { CorpusPage } from '../corpus/types';

/** About one course of 4 to 6 lessons. Tuned on the development split, never on customer sites. */
export const WORDS_PER_COURSE = 3000;
/** The most courses one build plans. */
export const MAX_COURSES = 4;
/** Product courses built from product pages alone, without documentation, are at most this many. */
export const MAX_COURSES_WITHOUT_DOCUMENTATION = 2;
/** Documentation below this many words is too thin to carry the plan alone: product pages join it. */
export const DOCUMENTATION_SUFFICIENT_WORDS = 1500;

/** The page card types that make topic material: articles about the organisation's field. */
const TOPIC_CARD_TYPES: ReadonlySet<string> = new Set(['article']);

export interface CourseCapacity {
  /** The most courses the material supports. */
  max: number;
  /** The most of them that may be product courses. */
  productMax: number;
  /** Whether rung-1 documentation alone holds `DOCUMENTATION_SUFFICIENT_WORDS`. */
  documentationSufficient: boolean;
}

function wordsOf(pages: CorpusPage[]): number {
  return pages.reduce((total, page) => total + page.wordCount, 0);
}

/** Whether the pages' documentation (rung 1) holds enough words to carry a plan without product pages. */
export function hasSufficientDocumentation(pages: CorpusPage[]): boolean {
  return wordsOf(pages.filter((page) => rungOf(page) === 1)) >= DOCUMENTATION_SUFFICIENT_WORDS;
}

/**
 * How many courses the material supports, at most `maxCourses`: one per 3,000 teachable words, from one to four. Without
 * sufficient documentation, at most two of them are product courses built from product pages; topic courses fill the
 * rest only as far as the articles' own words support them. `cards` names each page's type; without it no page counts
 * as an article.
 */
export function courseCapacity(
  pages: CorpusPage[],
  maxCourses: number,
  cards: ReadonlyMap<string, { type: string }> = new Map()
): CourseCapacity {
  const byWords = Math.min(MAX_COURSES, Math.max(1, Math.floor(wordsOf(pages) / WORDS_PER_COURSE)));
  const scopeMax = Math.max(1, maxCourses);
  const documentationSufficient = hasSufficientDocumentation(pages);
  if (documentationSufficient) {
    const max = Math.min(byWords, scopeMax);

    return { max, productMax: max, documentationSufficient };
  }

  const articleWords = wordsOf(pages.filter((page) => TOPIC_CARD_TYPES.has(cards.get(page.pageId)?.type ?? '')));
  const topicCourses = Math.floor(articleWords / WORDS_PER_COURSE);
  const max = Math.max(1, Math.min(byWords, scopeMax, MAX_COURSES_WITHOUT_DOCUMENTATION + topicCourses));

  return { max, productMax: Math.min(max, MAX_COURSES_WITHOUT_DOCUMENTATION), documentationSufficient };
}

/** The number of courses `courseCapacity` allows. */
export function courseCountFor(
  pages: CorpusPage[],
  maxCourses: number,
  cards?: ReadonlyMap<string, { type: string }>
): number {
  return courseCapacity(pages, maxCourses, cards).max;
}
