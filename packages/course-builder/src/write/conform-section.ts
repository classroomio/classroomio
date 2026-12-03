import { isTextBearing } from '../package/schema';
import type { BriefLesson, SectionBrief } from '../plan/briefs';
import type { LessonSpec } from '../plan/lesson-spec';
import {
  codeConformance,
  lessonConformance,
  needsRewrite,
  REWRITE_CHECKS,
  rewriteFailureCount,
  statedFailures,
  type LessonConformance
} from '../verify/conformance';
import type { StructuredCaller } from '../verify/types';
import {
  mergeCitations,
  writeSection,
  type CitedCaller,
  type CourseContext,
  type WrittenLesson,
  type WrittenSection
} from './section-writer';

export interface ConformedSection {
  section: WrittenSection;
  /** The final verdicts, one per lesson with a spec. */
  conformance: LessonConformance[];
  /** Lessons sent back to the writer, by key. */
  rewritten: string[];
  /** Rewritten lessons whose new version was kept because it failed fewer checks. */
  improved: string[];
  /** Lessons with a spec whose first check failed, kept as written, with why. */
  unchecked: UncheckedLesson[];
}

export interface UncheckedLesson {
  lessonKey: string;
  reason: string;
}

interface CheckedLessons {
  checked: Map<string, CheckedLesson>;
  unchecked: UncheckedLesson[];
}

interface CheckedLesson {
  lesson: WrittenLesson;
  conformance: LessonConformance;
}

/**
 * Settles the `fact-cited` failures of items the lesson states: the block that states such an item gets the plan's
 * blocks for it as citations, and the code checks are run again on the lesson with them.
 */
function withPlannedCitations(
  checked: CheckedLesson,
  briefLesson: BriefLesson,
  context: CourseContext,
  sources: ReadonlyMap<string, { text: string }>
): CheckedLesson {
  const { lesson, conformance } = checked;
  const blocks = [...lesson.blocks];
  const settled = new Set<string>();

  for (const failure of conformance.failures) {
    const item = briefLesson.spec?.teaches.find((candidate) => candidate.id === failure.subject);
    if (failure.check !== 'fact-cited' || !item || conformance.stated[item.id] !== 'yes') continue;

    const position = conformance.statedIn[item.id];
    const block = blocks[position];
    const planned = briefLesson.sources.flatMap((source) => {
      const blockIds = item.blockIds.filter((id) => source.blocks.some((candidate) => candidate.id === id));

      return blockIds.length
        ? [{ pageUrl: source.url, blockIds, contentHash: source.contentHash, fetchedAt: context.fetchedAt }]
        : [];
    });
    if (!planned.length || !block || !isTextBearing(block)) continue;

    blocks[position] = { ...block, citations: mergeCitations(block.citations, planned) };
    settled.add(item.id);
  }

  if (!settled.size) return checked;

  const cited = { ...lesson, blocks };
  const spec = briefLesson.spec!;
  const failures = [
    ...codeConformance(cited, spec, context.blockCatalogue, sources),
    ...statedFailures(spec.teaches, conformance.stated)
  ];

  return { lesson: cited, conformance: { ...conformance, failures } };
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function checkedLessons(
  caller: StructuredCaller,
  context: CourseContext,
  brief: SectionBrief,
  lessons: WrittenLesson[],
  signal?: AbortSignal
): Promise<CheckedLessons> {
  const sources = new Map(
    brief.lessons.flatMap((lesson) =>
      lesson.sources.flatMap((source) => source.blocks.map((block) => [block.id, block]))
    )
  );
  const unchecked: UncheckedLesson[] = [];
  const checked = await Promise.all(
    lessons.map(async (lesson) => {
      const briefLesson = brief.lessons.find((candidate) => candidate.key === lesson.key);
      const spec = briefLesson?.spec;
      if (!briefLesson || !spec?.teaches.length) return null;

      return lessonConformance(caller, lesson, spec, signal, context.blockCatalogue, sources).then(
        (conformance) => withPlannedCitations({ lesson, conformance }, briefLesson, context, sources),
        (error: unknown) => {
          unchecked.push({ lessonKey: lesson.key, reason: reasonOf(error) });

          return null;
        }
      );
    })
  );
  const passed = checked.filter((entry): entry is CheckedLesson => !!entry);

  return { checked: new Map(passed.map((entry) => [entry.lesson.key, entry])), unchecked };
}

function problemsOf(conformance: LessonConformance[]): string[] {
  return conformance.flatMap((entry) =>
    entry.failures
      .filter((failure) => REWRITE_CHECKS.has(failure.check))
      .map((failure) => `Lesson ${entry.lessonKey}: ${failure.problem}`)
  );
}

/** The taught items a lesson still does not deliver, as build-report gaps. */
function gapsOf(
  conformance: LessonConformance,
  spec: LessonSpec,
  title: string
): Array<{ topic: string; detail: string }> {
  const missing = new Set(
    conformance.failures
      .filter((failure) => failure.check === 'stated' || failure.check === 'fact-cited')
      .map((failure) => failure.subject)
  );

  return spec.teaches
    .filter((item) => missing.has(item.id))
    .map((item) => ({ topic: title, detail: `Not taught as planned: ${item.text}` }));
}

/**
 * The failing lessons written again, one request a lesson, with what each missed. Null when nothing could be
 * rewritten.
 */
async function rewriteFailing(
  caller: CitedCaller,
  context: CourseContext,
  brief: SectionBrief,
  failing: LessonConformance[],
  signal?: AbortSignal
): Promise<Pick<WrittenSection, 'lessons' | 'gaps'> | null> {
  const rewrites = await Promise.all(
    failing.map((entry) =>
      writeSection(caller, context, brief, { only: [entry.lessonKey], problems: problemsOf([entry]), signal }).catch(
        () => null
      )
    )
  );
  const written = rewrites.filter((rewrite): rewrite is WrittenSection => !!rewrite);

  return written.length
    ? { lessons: written.flatMap((rewrite) => rewrite.lessons), gaps: written.flatMap((rewrite) => rewrite.gaps) }
    : null;
}

/**
 * Checks each lesson of a written section against its spec, has the writer rewrite the failing lessons once with what
 * they missed, and keeps a rewrite only when it fails fewer checks. An item a lesson states without citing the plan's
 * blocks gets them as citations instead of a rewrite. Items still missing become gaps. A failed check or rewrite keeps
 * the lessons as written; a lesson whose first check failed is listed as unchecked.
 */
export async function conformSection(
  caller: CitedCaller & StructuredCaller,
  context: CourseContext,
  brief: SectionBrief,
  section: WrittenSection,
  signal?: AbortSignal
): Promise<ConformedSection> {
  const { checked: first, unchecked } = await checkedLessons(caller, context, brief, section.lessons, signal);
  const failing = [...first.values()].map((entry) => entry.conformance).filter(needsRewrite);
  const final = new Map(first);
  const gaps = [...section.gaps];
  const improved: string[] = [];

  if (failing.length) {
    const rewrite = await rewriteFailing(caller, context, brief, failing, signal);
    const { checked: again } = await checkedLessons(caller, context, brief, rewrite?.lessons ?? [], signal);

    for (const [key, after] of again) {
      if (rewriteFailureCount(after.conformance) >= rewriteFailureCount(first.get(key)!.conformance)) continue;

      final.set(key, after);
      improved.push(key);
      const rewrittenGaps = rewrite!.gaps.filter((gap) => gap.topic === after.lesson.title);
      gaps.splice(0, gaps.length, ...gaps.filter((gap) => gap.topic !== after.lesson.title), ...rewrittenGaps);
    }
  }

  const lessons = section.lessons.map((lesson) => final.get(lesson.key)?.lesson ?? lesson);
  for (const lesson of lessons) {
    const verdict = final.get(lesson.key)?.conformance;
    const spec = brief.lessons.find((candidate) => candidate.key === lesson.key)?.spec;
    if (verdict && spec) gaps.push(...gapsOf(verdict, spec, lesson.title));
  }

  return {
    section: { ...section, lessons, gaps },
    conformance: [...final.values()].map((entry) => entry.conformance),
    rewritten: failing.map((entry) => entry.lessonKey),
    improved,
    unchecked
  };
}
