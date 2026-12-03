import type { CorpusPage } from '../corpus/types';
import type { GlossaryEntry } from '../understand/glossary';
import type { PageCard } from '../understand/page-card';
import { wholeNameOnPage } from '../understand/page-card';

export const MAX_TAUGHT_ITEMS = 8;
const MAX_SPEC_TERMS = 6;

export type TaughtKind = 'fact' | 'procedure';

/** A page card item a lesson must teach. */
export interface TaughtItem {
  /** `pageId#f3` for the card's third key fact, `pageId#s1` for its first procedure. */
  id: string;
  kind: TaughtKind;
  pageId: string;
  /** The fact, or the procedure's title, as the card words it. */
  text: string;
  blockIds: string[];
  /** Procedures only: the steps the card counted, the fewest the lesson may show. */
  stepCount?: number;
  /**
   * Procedures only: set when `stepCount` counts the steps the page numbers itself; otherwise the card counted every
   * block the procedure cites, introductions included.
   */
  stepsNumbered?: boolean;
}

/** What a lesson must deliver, in terms code or a small model can check. */
export interface LessonSpec {
  teaches: TaughtItem[];
  /** The section objectives the lesson serves, numbered from 1. */
  objectives: number[];
  /** Glossary names the lesson must use verbatim. */
  terms: string[];
  words: { min: number; max: number };
  /** Blocks another lesson of the course teaches. */
  mustNotCite: string[];
}

const KIND_LETTER: Record<TaughtKind, string> = { fact: 'f', procedure: 's' };

export function taughtItemId(pageId: string, kind: TaughtKind, number: number): string {
  return `${pageId}#${KIND_LETTER[kind]}${number}`;
}

/** The planner's reference for a card item: `p3.f2` for key fact 2 of the page shown as p3. */
export function taughtItemRef(pageRef: string, kind: TaughtKind, number: number): string {
  return `${pageRef}.${KIND_LETTER[kind]}${number}`;
}

/** The card item an id names, or null when the card has no such item. */
export function taughtItem(id: string, cards: ReadonlyMap<string, PageCard>): TaughtItem | null {
  const match = /^(.*)#([fs])(\d+)$/.exec(id);
  if (!match) return null;

  const [, pageId, letter, digits] = match;
  const card = cards.get(pageId);
  const index = Number(digits) - 1;
  if (!card || index < 0) return null;

  if (letter === 'f') {
    const fact = card.keyFacts[index];

    return fact ? { id, kind: 'fact', pageId, text: fact.fact, blockIds: fact.blockIds } : null;
  }

  const procedure = card.procedures[index];
  if (!procedure) return null;

  const item: TaughtItem = {
    id,
    kind: 'procedure',
    pageId,
    text: procedure.title,
    blockIds: procedure.blockIds,
    stepCount: procedure.stepCount
  };

  return procedure.stepsNumbered === undefined ? item : { ...item, stepsNumbered: procedure.stepsNumbered };
}

/** Splits a planner reference into its page reference and item id parts; null when it is not `pN.fM` or `pN.sM`. */
export function parseTaughtRef(ref: string): { pageRef: string; kind: TaughtKind; number: number } | null {
  const match = /^\s*(p\d+)\.([fs])(\d+)\s*$/i.exec(ref);
  if (!match) return null;

  return {
    pageRef: match[1].toLowerCase(),
    kind: match[2].toLowerCase() === 'f' ? 'fact' : 'procedure',
    number: Number(match[3])
  };
}

interface RangedSource {
  pageId: string;
  fromBlockId?: string;
  toBlockId?: string;
}

/** The sources with each block range stretched to include the blocks the taught items on its page cite. */
export function widenSources<Source extends RangedSource>(
  sources: Source[],
  items: TaughtItem[],
  pages: ReadonlyMap<string, CorpusPage>
): Source[] {
  return sources.map((source) => {
    const page = pages.get(source.pageId);
    if (!page || (!source.fromBlockId && !source.toBlockId)) return source;

    const order = new Map(page.blocks.map((block, index) => [block.id, index]));
    const cited = items
      .filter((item) => item.pageId === source.pageId)
      .flatMap((item) => item.blockIds)
      .map((blockId) => order.get(blockId))
      .filter((index): index is number => index !== undefined);
    if (!cited.length) return source;

    const from = source.fromBlockId ? order.get(source.fromBlockId)! : 0;
    const to = source.toBlockId ? order.get(source.toBlockId)! : page.blocks.length - 1;
    const widenedFrom = Math.min(from, ...cited);
    const widenedTo = Math.max(to, ...cited);
    const widened: Source = { ...source };
    if (source.fromBlockId) widened.fromBlockId = page.blocks[widenedFrom].id;
    if (source.toBlockId) widened.toBlockId = page.blocks[widenedTo].id;

    return widened;
  });
}

function normalised(text: string): string {
  return text.normalize('NFKC').toLowerCase();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** The lesson's word band from the words of the blocks its items cite. */
export function wordBand(sourceWords: number): { min: number; max: number } {
  return {
    min: Math.round(clamp(0.35 * sourceWords, 120, 500)),
    max: Math.round(clamp(1.2 * sourceWords, 300, 1400))
  };
}

interface SpecLesson {
  key: string;
  teaches?: string[];
  objectives?: number[];
}

/**
 * The spec of every lesson of one course, by lesson key, from the items each lesson teaches. `glossary` is the course's
 * glossary, most used names first.
 */
export function lessonSpecs(
  lessons: SpecLesson[],
  pages: ReadonlyMap<string, CorpusPage>,
  cards: ReadonlyMap<string, PageCard>,
  glossary: GlossaryEntry[]
): Map<string, LessonSpec> {
  const blocksById = new Map(
    [...pages.values()].flatMap((page) => page.blocks.map((block) => [block.id, block] as const))
  );
  const itemsByLesson = new Map(
    lessons.map((lesson) => [
      lesson.key,
      (lesson.teaches ?? [])
        .map((id) => taughtItem(id, cards))
        .filter((item): item is TaughtItem => !!item)
        .map((item) => {
          if (item.kind !== 'procedure' || item.stepsNumbered !== undefined) return item;

          const blocks = item.blockIds.map((blockId) => blocksById.get(blockId));
          const hasStepBlocks = blocks.some((block) => block?.kind === 'step');
          const countedFewerThanCited = blocks.every((block) => !!block) && item.stepCount! < blocks.length;

          return { ...item, stepsNumbered: hasStepBlocks || countedFewerThanCited };
        })
    ])
  );
  const blockText = new Map([...blocksById].map(([blockId, block]) => [blockId, block.text]));

  return new Map(
    lessons.map((lesson) => {
      const items = itemsByLesson.get(lesson.key)!;
      const ownBlocks = new Set(items.flatMap((item) => item.blockIds));
      const citedText = [...ownBlocks].map((blockId) => blockText.get(blockId) ?? '').join('\n');
      const searchable = normalised(citedText);
      const taughtPages = new Set(items.map((item) => item.pageId));
      const terms = glossary
        .filter((entry) => entry.pageIds.some((pageId) => taughtPages.has(pageId)))
        .filter((entry) => wholeNameOnPage(normalised(entry.name), searchable) !== null)
        .slice(0, MAX_SPEC_TERMS)
        .map((entry) => entry.name);
      const sourceWords = citedText.split(/\s+/).filter(Boolean).length;
      const mustNotCite = [
        ...new Set(
          lessons
            .filter((other) => other.key !== lesson.key)
            .flatMap((other) => itemsByLesson.get(other.key)!.flatMap((item) => item.blockIds))
            .filter((blockId) => !ownBlocks.has(blockId))
        )
      ];

      return [
        lesson.key,
        { teaches: items, objectives: lesson.objectives ?? [], terms, words: wordBand(sourceWords), mustNotCite }
      ];
    })
  );
}
