import type { CorpusBlock } from '../corpus/types';
import {
  isTextBearing,
  type Citation,
  type LessonBlock,
  type PackageCourse,
  type PackageLesson,
  type PackageSection
} from '../package/schema';
import { checkAnswerKey, checkTermPairs } from '../verify/answer-keys';
import { isGrounded, checkLessonClaims } from '../verify/claims';
import { stopsChecking, withRetries } from '../verify/check-course';
import { numberColumns } from '../verify/conformance';
import { lessonTarget, questionTarget, type BlockLookup, type StructuredCaller } from '../verify/types';
import type { ConcurrencyLimiter } from '../understand/card-limiter';
import { mapLimit } from '../util/map-limit';
import type { LessonQuestion, LessonTerm, Reinforcement, ReinforcementAsk, SectionSteps } from './quizzes';
import {
  figureGroups,
  mergeCitations,
  writerEntries,
  type CatalogueBlock,
  type CatalogueFigures,
  type CatalogueMap,
  type CataloguePages,
  type CataloguePracticeRound,
  type CatalogueRecap,
  type CatalogueReference,
  type PageCatalogueBlock,
  type QuizCatalogueBlock
} from './section-writer';

/**
 * What the section quiz requests are asked to write, from the quiz-authored entries of a catalogue: a practice page
 * entry asks for key terms (its match round) and a procedure (its order round).
 */
export function reinforcementAsk(catalogue: readonly CatalogueBlock[]): ReinforcementAsk {
  const from = (kind: QuizCatalogueBlock['from']) =>
    catalogue.some((entry) => entry.by === 'quiz' && entry.from === kind);
  const practice = catalogue.some((entry) => entry.by === 'page' && !!entry.pages.practice);

  return {
    questions: from('question'),
    terms: from('pairs') || practice,
    ...(practice && { steps: true })
  };
}

/** The fewest verified terms of one lesson that make a deck. */
export const MIN_DECK_TERMS = 2;

export interface RemovedReinforcement {
  kind: 'question' | 'lesson' | 'section';
  target: string;
  reason: string;
}

export interface CheckedReinforcement {
  questions: LessonQuestion[];
  /** Each lesson's verified terms, two or more. */
  decks: Array<{ lessonKey: string; terms: LessonTerm[] }>;
  /** Procedures for practice pages, checked in code when written. */
  steps: SectionSteps[];
  removed: RemovedReinforcement[];
}

const DEFAULT_CONCURRENCY = 24;

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The terms of a lesson as a lesson of one text block each, `term: meaning`, citing the blocks it cites. */
function termClaims(lessonKey: string, terms: LessonTerm[], citationsOf: (blockIds: string[]) => Citation[]) {
  return {
    key: lessonKey,
    title: lessonKey,
    sourceUrls: [],
    blocks: terms.map(
      (term): LessonBlock => ({
        type: 'text',
        html: `<p>${escapeHtml(term.term)}: ${escapeHtml(term.meaning)}</p>`,
        citations: citationsOf(term.supportBlockIds)
      })
    )
  };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Checks what the quiz stage wrote for the lessons, as quiz questions are checked: each in-lesson question is solved
 * blind against the blocks it cites and its wrong options audited (`checkAnswerKey`); each lesson's terms, when it has
 * at least `MIN_DECK_TERMS`, are matched blind to their shuffled meanings (`checkTermPairs`) and each meaning is
 * checked as a claim against the blocks it cites. What fails, or cannot be checked after retries, is dropped and
 * listed; a lesson left with fewer than `MIN_DECK_TERMS` terms gets no deck, and a section whose quiz was written
 * without the ask is listed too. Checks run `concurrency` at a time, each also holding a slot of `limiter` when given. A
 * spent budget or an unusable model rejects the check.
 */
export async function checkReinforcement(
  caller: StructuredCaller,
  reinforcement: Reinforcement,
  blocks: BlockLookup,
  citationsOf: (blockIds: string[]) => Citation[],
  options: { concurrency?: number; limiter?: ConcurrencyLimiter; signal?: AbortSignal } = {}
): Promise<CheckedReinforcement> {
  const removed: RemovedReinforcement[] = (reinforcement.skippedSections ?? []).map((section) => ({
    kind: 'section',
    target: `section:${section.sectionKey}`,
    reason: `in-lesson questions and key terms not written: ${section.reason}`
  }));
  const questions: Array<LessonQuestion | null> = reinforcement.questions.map(() => null);
  const termsByLesson = new Map<string, LessonTerm[]>();
  for (const term of reinforcement.terms)
    termsByLesson.set(term.lessonKey, [...(termsByLesson.get(term.lessonKey) ?? []), term]);
  const decks: CheckedReinforcement['decks'] = [];
  const failed = (error: unknown) => {
    if (stopsChecking(error)) throw error;

    return `it could not be checked: ${reasonOf(error)}`;
  };

  const questionJobs = reinforcement.questions.map((entry, index) => async () => {
    const target = questionTarget(`lesson-${entry.lessonKey}`, 1);
    const problem = await withRetries(
      () =>
        checkAnswerKey(
          caller,
          entry.question,
          { group: `lesson-${entry.lessonKey}`, index: 1 },
          blocks,
          options.signal
        ),
      options.signal
    ).then((issues) => (issues.length ? issues.map((issue) => issue.reason).join('; ') : null), failed);
    if (problem) {
      removed.push({ kind: 'question', target, reason: `in-lesson question removed: ${problem}` });
      return;
    }

    questions[index] = entry;
  });
  const deckJobs = [...termsByLesson].map(([lessonKey, terms]) => async () => {
    const target = lessonTarget(lessonKey);
    if (terms.length < MIN_DECK_TERMS) {
      removed.push({ kind: 'lesson', target, reason: `key terms not made a deck: only ${terms.length} written` });
      return;
    }

    const lesson = termClaims(lessonKey, terms, citationsOf);
    const checks = await withRetries(
      () =>
        Promise.all([
          checkTermPairs(caller, terms, blocks, options.signal),
          checkLessonClaims(caller, lesson, blocks, { signal: options.signal })
        ]),
      options.signal
    ).catch((error: unknown) => failed(error));
    if (typeof checks === 'string') {
      removed.push({ kind: 'lesson', target, reason: `key terms removed: ${checks}` });
      return;
    }

    const [matched, claims] = checks;
    const kept = terms.filter((term, index) => {
      const results = claims.results.filter((result) => result.claim.blockIndex === index);
      const problem =
        matched[index] ??
        (!results.length
          ? 'its meaning is too short to check'
          : results.every(isGrounded)
            ? null
            : `its meaning is not stated by the blocks it cites: ${results.find((result) => !isGrounded(result))!.reason}`);
      if (problem) removed.push({ kind: 'lesson', target, reason: `key term "${term.term}" removed: ${problem}` });

      return !problem;
    });
    if (kept.length < MIN_DECK_TERMS) {
      removed.push({ kind: 'lesson', target, reason: `key terms not made a deck: ${kept.length} verified` });
      return;
    }

    decks.push({ lessonKey, terms: kept });
  });
  await mapLimit([...questionJobs, ...deckJobs], options.concurrency ?? DEFAULT_CONCURRENCY, (job) =>
    options.limiter ? options.limiter.run(job, options.signal) : job()
  );

  return {
    questions: questions.filter((entry): entry is LessonQuestion => !!entry),
    decks: [...termsByLesson.keys()].flatMap((key) => decks.filter((deck) => deck.lessonKey === key)),
    steps: reinforcement.steps ?? [],
    removed
  };
}

/** The fewest items of a practice round: with fewer, matching or ordering is a guess. */
export const MIN_PRACTICE_ITEMS = 3;
const MAX_PRACTICE_ITEMS = 8;
/** The most rounds a practice page holds, the host's limit (`PRACTICE_MAX_ROUNDS` in core). */
export const MAX_PRACTICE_ROUNDS = 4;
const MAX_PRACTICE_TERM = 80;
const MAX_PRACTICE_MEANING = 200;

const folded = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();

/** Whether `text` contains `term` as whole words, ignoring case and accents. */
export function namesTerm(text: string, term: string): boolean {
  const wanted = folded(term)
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return !!wanted && new RegExp(`(?<![\\p{L}\\p{N}])${wanted}(?![\\p{L}\\p{N}])`, 'u').test(folded(text));
}

/**
 * The pairs of a practice match round from a section's verified terms: each term once, short enough for the page, and
 * none whose meaning names its own term or another term of the section, which would give the match away; the first
 * eight. The rest are listed.
 */
export function practicePairs(terms: LessonTerm[]): {
  pairs: LessonTerm[];
  left: Array<{ term: string; reason: string }>;
} {
  const left: Array<{ term: string; reason: string }> = [];
  const pairs = terms.filter((entry, index) => {
    const named = terms.find((other) => namesTerm(entry.meaning, other.term));
    const reason =
      terms.findIndex((other) => folded(other.term) === folded(entry.term)) !== index
        ? 'it repeats a term of the section'
        : entry.term.length > MAX_PRACTICE_TERM || entry.meaning.length > MAX_PRACTICE_MEANING
          ? 'it is too long for the page'
          : named
            ? `its meaning names "${named.term}", which gives the match away`
            : null;
    if (reason) left.push({ term: entry.term, reason });

    return !reason;
  });

  return { pairs: pairs.slice(0, MAX_PRACTICE_ITEMS), left };
}

/** What code builds a course's map, recap and quick reference from besides the course itself. */
export interface CourseOutline {
  /** The course outcomes the plan set. */
  outcomes: string[];
  /** The planned sections: the objectives the plan set for each, and the objectives each lesson serves, numbered from 1. */
  sections: Array<{ objectives: string[]; lessons: Array<{ key: string; objectives: number[] }> }>;
  /** Source blocks by id, for the number tables of the blocks the lessons cite. */
  blocks: ReadonlyMap<string, Pick<CorpusBlock, 'kind' | 'text' | 'headingPath'>>;
}

/** The pages of a whole course, each built once a course. */
export type CoursePageKind = 'map' | 'recap' | 'reference';

/** The fewest sections of a course that get a map, and of its sections with objectives that get a recap. */
export const MIN_PAGE_SECTIONS = 2;
/** The fewest entries of a quick reference, its terms, procedures and tables counted together. */
export const MIN_REFERENCE_ENTRIES = 5;

export interface CoursePages {
  /** Each page built and accepted, as a block of the page entry's type; absent when it was not. */
  blocks: Partial<Record<CoursePageKind, LessonBlock>>;
  /** Why each page not built was left out. */
  skipped: Partial<Record<CoursePageKind, string>>;
  /** Pages built but rejected by the entry's `validate` or citing no block. */
  removed: RemovedReinforcement[];
}

function htmlText(html: string): string {
  return html
    .replace(/<br\s*\/?>|<\/(?:p|li|h[1-6]|div|tr|td|th|blockquote|ul|ol)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

const sentenceKey = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s.!?…:;,]+$/u, '');

/** The sentences of a course's text and callout blocks, normalised for comparing (`sentenceKey`). */
function lessonSentences(course: PackageCourse): Set<string> {
  return new Set(
    course.sections.flatMap((section) =>
      section.lessons.flatMap((lesson) =>
        lesson.blocks.flatMap((block) =>
          block.type === 'text' || block.type === 'callout'
            ? htmlText(block.html)
                .split(/(?<=[.!?…])\s+|\n+/u)
                .map(sentenceKey)
                .filter(Boolean)
            : []
        )
      )
    )
  );
}

function citationsOfBlocks(lessons: PackageLesson[]): Citation[] {
  return lessons
    .flatMap((lesson) => lesson.blocks.flatMap((block) => (isTextBearing(block) ? block.citations : [])))
    .reduce<Citation[]>((merged, citation) => mergeCitations(merged, [citation]), []);
}

/**
 * The map, recap and quick reference of a course, from the page entries of the catalogue that build them, its verified
 * term decks and its outline; none repeats a sentence of its lessons' text or callouts, compared ignoring case, spacing
 * and trailing punctuation: an objective, outcome or meaning that does is dropped, and a procedure step keeps only its
 * heading.
 *
 * - The map, for a course of at least `MIN_PAGE_SECTIONS` sections: each lesson with the objectives it serves and its
 *   verified terms. It cites the blocks its lessons and terms cite.
 * - The recap, when at least `MIN_PAGE_SECTIONS` sections have objectives: each such section with the objectives its
 *   lessons serve and its verified terms, then the course outcomes. It cites the blocks those sections and terms cite.
 * - The quick reference, when it holds at least `MIN_REFERENCE_ENTRIES` entries: every verified term with its meaning
 *   and lesson, the steps of every block whose writer entry states a procedure, and the number tables of the source
 *   blocks the lessons cite. It cites the terms' blocks, the procedure blocks' citations and the tables' blocks.
 *
 * A page the entry's `validate` rejects, that cites no block, or whose building throws is left out and listed.
 */
export function coursePages(
  course: PackageCourse,
  decks: CheckedReinforcement['decks'],
  catalogue: readonly CatalogueBlock[],
  citationsOf: (blockIds: string[]) => Citation[],
  outline: CourseOutline
): CoursePages {
  const result: CoursePages = { blocks: {}, skipped: {}, removed: [] };
  const entryFor = (kind: keyof CataloguePages) =>
    catalogue.find((entry): entry is PageCatalogueBlock => entry.by === 'page' && !!entry.pages[kind]);
  const copied = lessonSentences(course);
  const fresh = (text: string) => !copied.has(sentenceKey(text));
  const lessons = course.sections.flatMap((section) => section.lessons);
  const titles = new Map(lessons.map((lesson) => [lesson.key, lesson.title]));
  const termsOf = (keys: ReadonlySet<string>) => {
    const seen = new Set<string>();

    return decks
      .filter((deck) => keys.has(deck.lessonKey))
      .flatMap((deck) => deck.terms)
      .filter((term) => !seen.has(folded(term.term)) && !!seen.add(folded(term.term)));
  };
  const keysOf = (sections: PackageSection[]) =>
    new Set(sections.flatMap((section) => section.lessons.map((lesson) => lesson.key)));
  const termCitations = (keys: ReadonlySet<string>) =>
    citationsOf([...new Set(termsOf(keys).flatMap((term) => term.supportBlockIds))]);
  const planned = new Map(
    outline.sections.flatMap((section) => section.lessons.map((lesson) => [lesson.key, { section, lesson }] as const))
  );
  const objectivesOf = (lesson: PackageLesson) => {
    const plan = planned.get(lesson.key);

    return [...new Set(plan?.lesson.objectives ?? [])]
      .map((number) => plan!.section.objectives[number - 1])
      .filter((point): point is string => !!point && fresh(point));
  };
  const guarded = (kind: CoursePageKind, build: () => void) => {
    try {
      build();
    } catch (error) {
      result.removed.push({
        kind: 'section',
        target: `course:${course.key}`,
        reason: `${kind} page not placed: building it failed: ${reasonOf(error)}`
      });
    }
  };
  const settle = (
    kind: CoursePageKind,
    entry: PageCatalogueBlock,
    input: Record<string, unknown>,
    citations: Citation[]
  ) => {
    const problems = citations.length ? entry.validate(input) : ['it cites no block of the sources'];
    if (problems.length) {
      result.removed.push({
        kind: 'section',
        target: `course:${course.key}`,
        reason: `${kind} page not placed: ${problems.join('; ')}`
      });
      return;
    }

    result.blocks[kind] = { type: 'block', blockType: entry.type, input, citations };
  };

  const mapEntry = entryFor('map');
  if (mapEntry)
    guarded('map', () => {
      const map: CatalogueMap = {
        title: course.title,
        sections: course.sections.map((section) => ({
          title: section.title,
          lessons: section.lessons.map((lesson) => ({
            title: lesson.title,
            points: objectivesOf(lesson),
            terms: termsOf(new Set([lesson.key])).map((term) => term.term)
          }))
        }))
      };
      const mapped = map.sections.flatMap((section) => section.lessons);
      const described = mapped.filter((lesson) => lesson.points.length || lesson.terms.length).length;
      if (course.sections.length < MIN_PAGE_SECTIONS)
        result.skipped.map = `the course has ${course.sections.length} section, fewer than ${MIN_PAGE_SECTIONS}`;
      else if (described * 2 < mapped.length)
        result.skipped.map = `${described} of ${mapped.length} lessons have objectives or key terms, fewer than half`;
      else {
        const keys = keysOf(course.sections);
        settle(
          'map',
          mapEntry,
          mapEntry.pages.map!(map),
          mergeCitations(citationsOfBlocks(lessons), termCitations(keys))
        );
      }
    });

  const recapEntry = entryFor('recap');
  if (recapEntry)
    guarded('recap', () => {
      const summarized = course.sections.flatMap((section) => {
        const points = [...new Set(section.lessons.flatMap(objectivesOf))];

        return points.length ? [{ section, keys: keysOf([section]), points }] : [];
      });
      if (summarized.length < MIN_PAGE_SECTIONS) {
        result.skipped.recap = `${summarized.length} section${summarized.length === 1 ? ' has' : 's have'} objectives, fewer than ${MIN_PAGE_SECTIONS}`;
        return;
      }

      const recap: CatalogueRecap = {
        title: course.title,
        sections: summarized.map(({ section, keys, points }) => ({
          title: section.title,
          points,
          terms: termsOf(keys).map((term) => term.term)
        })),
        outcomes: outline.outcomes.filter(fresh)
      };
      const keys = keysOf(summarized.map(({ section }) => section));
      settle(
        'recap',
        recapEntry,
        recapEntry.pages.recap!(recap),
        mergeCitations(citationsOfBlocks(summarized.flatMap(({ section }) => section.lessons)), termCitations(keys))
      );
    });

  const referenceEntry = entryFor('reference');
  if (referenceEntry)
    guarded('reference', () => {
      const keys = keysOf(course.sections);
      const terms = termsOf(keys).filter((term) => fresh(term.meaning));
      const procedureEntries = new Map(
        writerEntries(catalogue).flatMap((entry) => (entry.procedure ? [[entry.type, entry.procedure] as const] : []))
      );
      const found = lessons.flatMap((lesson) => {
        let heading = '';

        return lesson.blocks.flatMap((block) => {
          if (block.type === 'text') {
            const last = [...block.html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].pop();
            if (last) heading = htmlText(last[1]).replace(/\s+/g, ' ').trim();
            return [];
          }
          const steps = block.type === 'block' ? procedureEntries.get(block.blockType)?.(block.input) : null;
          if (block.type !== 'block' || !steps?.length) return [];

          return [
            {
              title: heading || lesson.title,
              lesson: lesson.title,
              steps: steps.map((step) => (fresh(step.body) ? step : { heading: step.heading, body: '' })),
              citations: block.citations
            }
          ];
        });
      });
      const stepsKey = (procedure: (typeof found)[number]) =>
        JSON.stringify(procedure.steps.map((step) => folded(step.heading)));
      const procedures: typeof found = [];
      for (const procedure of found) {
        const named = procedures.filter((known) => folded(known.title) === folded(procedure.title));
        if (named.some((known) => stepsKey(known) === stepsKey(procedure))) continue;
        if (!named.length) {
          procedures.push(procedure);
          continue;
        }

        const title = `${procedure.title}: ${procedure.steps[0].heading}`;
        if (!procedures.some((known) => folded(known.title) === folded(title)))
          procedures.push({ ...procedure, title });
      }
      const cited = new Map<string, Citation>();
      for (const citation of citationsOfBlocks(lessons))
        for (const blockId of citation.blockIds)
          if (!cited.has(blockId)) cited.set(blockId, { ...citation, blockIds: [blockId] });
      const seen = new Set<string>();
      const tables: Array<{ figures: CatalogueFigures; citation: Citation }> = [];
      for (const [blockId, citation] of cited) {
        const block = outline.blocks.get(blockId);
        for (const { figures } of block ? figureGroups(numberColumns(block), false) : []) {
          const key = JSON.stringify([figures.columns, figures.rows]);
          if (seen.has(key)) continue;

          seen.add(key);
          tables.push({ figures, citation });
        }
      }
      const count = terms.length + procedures.length + tables.length;
      if (count < MIN_REFERENCE_ENTRIES)
        result.skipped.reference = `it holds ${count} entries (terms, procedures and tables), fewer than ${MIN_REFERENCE_ENTRIES}`;
      else {
        const reference: CatalogueReference = {
          terms: terms.map((term) => ({
            term: term.term,
            meaning: term.meaning,
            lesson: titles.get(term.lessonKey) ?? ''
          })),
          procedures: procedures.map(({ title, lesson, steps }) => ({ title, lesson, steps })),
          tables: tables.map(({ figures }) => figures)
        };
        const citations = [
          ...procedures.flatMap((procedure) => procedure.citations),
          ...tables.map(({ citation }) => citation)
        ].reduce<Citation[]>(
          (merged, citation) => mergeCitations(merged, [citation]),
          citationsOf([...new Set(terms.flatMap((term) => term.supportBlockIds))])
        );
        settle('reference', referenceEntry, referenceEntry.pages.reference!(reference), citations);
      }
    });

  return result;
}

/**
 * Where a block that reinforces teaching goes in a lesson: right after the last text-bearing block that cites one of
 * `supportBlockIds`, or after the last text-bearing block when none cites them or only the first does (an introduction
 * announces what the lesson then teaches), past the screenshots and videos that directly follow it; at the end when the
 * lesson has no text.
 */
export function reinforcementPosition(blocks: LessonBlock[], supportBlockIds: string[]): number {
  const support = new Set(supportBlockIds);
  const textual = blocks.flatMap((block, index) => (isTextBearing(block) ? [index] : []));
  const citing = textual.filter((index) => {
    const block = blocks[index];

    return isTextBearing(block) && block.citations.some((citation) => citation.blockIds.some((id) => support.has(id)));
  });
  const anchor =
    citing.length && citing[citing.length - 1] !== textual[0] ? citing[citing.length - 1] : textual[textual.length - 1];
  if (anchor === undefined) return blocks.length;

  let position = anchor + 1;
  while (position < blocks.length && (blocks[position].type === 'image' || blocks[position].type === 'video'))
    position += 1;

  return position;
}

/**
 * What was placed in a course: in-lesson questions, term decks, section practice pages (`pages`) and the course's map,
 * recap and quick reference.
 */
export type PlacedReinforcement = { questions: number; decks: number; pages: number } & Record<CoursePageKind, number>;

/**
 * Puts the verified in-lesson questions and term decks into their lessons as blocks of the catalogue's quiz-authored
 * types, each at `reinforcementPosition`, a question before a deck at the same place, and a practice page at the end of
 * each section's last lesson: a match round, then an order round for each planned section the section holds, up to
 * `MAX_PRACTICE_ROUNDS`. With an `outline`, the course's pages (`coursePages`) go in too: its map at the start of its
 * first lesson, its recap then its quick reference at the end of its last lesson, after that section's practice page.
 * An item whose lesson is not in the course, whose type the catalogue lacks, whose input the entry's `validate`
 * rejects, that cites no block of the sources, or whose building throws is left out and listed, as is a procedure past
 * the round limit.
 */
export function placeReinforcement(
  course: PackageCourse,
  checked: Pick<CheckedReinforcement, 'questions' | 'decks'> & Partial<Pick<CheckedReinforcement, 'steps'>>,
  catalogue: readonly CatalogueBlock[],
  citationsOf: (blockIds: string[]) => Citation[],
  outline?: CourseOutline
): {
  course: PackageCourse;
  removed: RemovedReinforcement[];
  placed: PlacedReinforcement;
} {
  const questionEntry = catalogue.find(
    (entry): entry is Extract<QuizCatalogueBlock, { from: 'question' }> =>
      entry.by === 'quiz' && entry.from === 'question'
  );
  const pairsEntry = catalogue.find(
    (entry): entry is Extract<QuizCatalogueBlock, { from: 'pairs' }> => entry.by === 'quiz' && entry.from === 'pairs'
  );
  const practiceEntry = catalogue.find(
    (entry): entry is PageCatalogueBlock => entry.by === 'page' && !!entry.pages.practice
  );
  const lessonKeys = new Set(course.sections.flatMap((section) => section.lessons.map((lesson) => lesson.key)));
  const removed: RemovedReinforcement[] = [];
  const placed: PlacedReinforcement = { questions: 0, decks: 0, pages: 0, map: 0, recap: 0, reference: 0 };
  const items: Array<{
    lessonKey: string;
    supportBlockIds: string[];
    block: LessonBlock;
    kind: 'questions' | 'decks';
  }> = [];
  const add = (
    kind: 'questions' | 'decks',
    lessonKey: string,
    entry: QuizCatalogueBlock | undefined,
    input: (() => Record<string, unknown>) | null,
    supportBlockIds: string[],
    target: RemovedReinforcement
  ) => {
    const citations = citationsOf(supportBlockIds);
    let built: Record<string, unknown> | null = null;
    let problems: string[];
    try {
      built = entry && input ? input() : null;
      problems = !lessonKeys.has(lessonKey)
        ? ['its lesson is not in the course']
        : !entry || !built
          ? ['the catalogue has no block type for it']
          : !citations.length
            ? ['it cites no block of the sources']
            : entry.validate(built);
    } catch (error) {
      problems = [`building it failed: ${reasonOf(error)}`];
    }
    if (problems.length) {
      removed.push({ ...target, reason: `${target.reason}: ${problems.join('; ')}` });
      return;
    }

    items.push({
      lessonKey,
      supportBlockIds,
      kind,
      block: { type: 'block', blockType: entry!.type, input: built!, citations }
    });
  };

  for (const entry of checked.questions) {
    const { prompt, options } = entry.question;
    add(
      'questions',
      entry.lessonKey,
      questionEntry,
      questionEntry ? () => questionEntry.fromQuestion({ prompt, options }) : null,
      entry.question.supportBlockIds,
      {
        kind: 'question',
        target: questionTarget(`lesson-${entry.lessonKey}`, 1),
        reason: 'in-lesson question not placed'
      }
    );
  }
  for (const deck of pairsEntry || !practiceEntry ? checked.decks : []) {
    add(
      'decks',
      deck.lessonKey,
      pairsEntry,
      pairsEntry ? () => pairsEntry.fromPairs(deck.terms.map(({ term, meaning }) => ({ term, meaning }))) : null,
      [...new Set(deck.terms.flatMap((term) => term.supportBlockIds))],
      { kind: 'lesson', target: lessonTarget(deck.lessonKey), reason: 'key terms deck not placed' }
    );
  }
  const pages = new Map<string, LessonBlock>();
  const usedSteps = new Set<SectionSteps>();
  for (const section of practiceEntry ? course.sections : []) {
    const keys = new Set(section.lessons.map((lesson) => lesson.key));
    const target = `section:${section.key}`;
    const { pairs, left } = practicePairs(
      checked.decks.filter((deck) => keys.has(deck.lessonKey)).flatMap((deck) => deck.terms)
    );
    for (const entry of left) {
      removed.push({
        kind: 'section',
        target,
        reason: `key term "${entry.term}" left off the practice page: ${entry.reason}`
      });
    }
    const procedures = (checked.steps ?? []).filter(
      (entry) => !usedSteps.has(entry) && entry.lessonKeys.some((key) => keys.has(key))
    );
    procedures.forEach((entry) => usedSteps.add(entry));
    const match: CataloguePracticeRound[] =
      pairs.length >= MIN_PRACTICE_ITEMS
        ? [{ type: 'match', pairs: pairs.map(({ term, meaning }) => ({ term, meaning })) }]
        : [];
    const ordered = procedures.slice(0, MAX_PRACTICE_ROUNDS - match.length);
    for (const entry of procedures.slice(ordered.length)) {
      removed.push({
        kind: 'section',
        target,
        reason: `procedure "${entry.prompt}" left off the practice page: it holds at most ${MAX_PRACTICE_ROUNDS} rounds`
      });
    }
    const rounds: CataloguePracticeRound[] = [
      ...match,
      ...ordered.map((entry) => ({ type: 'order' as const, prompt: entry.prompt, steps: entry.steps }))
    ];
    if (!rounds.length) continue;

    const citations = citationsOf([
      ...new Set([
        ...pairs.flatMap((pair) => pair.supportBlockIds),
        ...ordered.flatMap((entry) => entry.supportBlockIds)
      ])
    ]);
    let input: Record<string, unknown> | undefined;
    let problems: string[];
    try {
      input = practiceEntry!.pages.practice!(rounds);
      problems = citations.length ? practiceEntry!.validate(input) : ['it cites no block of the sources'];
    } catch (error) {
      problems = [`building it failed: ${reasonOf(error)}`];
    }
    if (problems.length) {
      removed.push({ kind: 'section', target, reason: `practice page not placed: ${problems.join('; ')}` });
      continue;
    }

    pages.set(section.lessons[section.lessons.length - 1].key, {
      type: 'block',
      blockType: practiceEntry!.type,
      input: input!,
      citations
    });
  }
  const whole: CoursePages = outline
    ? coursePages(course, checked.decks, catalogue, citationsOf, outline)
    : { blocks: {}, skipped: {}, removed: [] };
  removed.push(...whole.removed);
  const lessons = course.sections.flatMap((section) => section.lessons);
  const first = lessons[0]?.key;
  const last = lessons[lessons.length - 1]?.key;
  const courseBlocks = (kinds: CoursePageKind[]) =>
    kinds.flatMap((kind) => {
      const block = whole.blocks[kind];

      return block ? [{ kind, block }] : [];
    });
  if (!items.length && !pages.size && !Object.keys(whole.blocks).length) return { course, removed, placed };

  const sections = course.sections.map((section) => ({
    ...section,
    lessons: section.lessons.map((lesson) => {
      const own = items.filter((item) => item.lessonKey === lesson.key);
      const page = pages.get(lesson.key);
      const opening = lesson.key === first ? courseBlocks(['map']) : [];
      const closing = lesson.key === last ? courseBlocks(['recap', 'reference']) : [];
      if (!own.length && !page && !opening.length && !closing.length) return lesson;

      const at = own.map((item) => ({ item, position: reinforcementPosition(lesson.blocks, item.supportBlockIds) }));
      const blocks = [...lesson.blocks];
      for (const { item, position } of [...at].reverse().sort((left, right) => right.position - left.position)) {
        blocks.splice(position, 0, item.block);
        placed[item.kind] += 1;
      }
      if (page) {
        blocks.push(page);
        placed.pages += 1;
      }
      for (const { kind, block } of opening) {
        blocks.unshift(block);
        placed[kind] += 1;
      }
      for (const { kind, block } of closing) {
        blocks.push(block);
        placed[kind] += 1;
      }

      return { ...lesson, blocks };
    })
  }));

  return { course: { ...course, sections }, removed, placed };
}
