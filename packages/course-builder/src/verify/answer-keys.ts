import * as z from 'zod/v4';

import { BudgetExceededError, ModelConfigError } from '../llm/types';
import type { QuizQuestion } from '../package/schema';
import { questionTarget, type BlockLookup, type CheckIssue, type SourceBlock, type StructuredCaller } from './types';

export const BLIND_SOLVES = 3;

export const ZBlindAnswer = z.object({
  chosen: z.array(z.string()),
  reason: z.string()
});

export const ZOptionAudit = z.object({
  options: z.array(z.object({ label: z.string(), alsoCorrect: z.boolean(), reason: z.string() }))
});

export const BLIND_SOLVER_SYSTEM = [
  'You answer one quiz question using only the source text given, as a careful learner would.',
  'Choose the option labels the source text shows to be correct: exactly one for a single-answer or true/false question,',
  'every correct one for a multiple-answer question. Copy each chosen label exactly as written.'
].join(' ');

export const OPTION_AUDIT_SYSTEM = [
  'You audit the wrong options of a quiz question against the source text given.',
  'For each listed option, say whether the source text makes it also correct, or correct under a reasonable reading.',
  'A question is only fair when every listed option is clearly wrong according to the source.'
].join(' ');

const KEYED_TYPES = new Set<QuizQuestion['type']>(['single', 'multiple', 'true-false']);

/**
 * How much longer than its longest wrong option the correct option of a single-choice question may be before its
 * length gives it away: 1.3 times and 10 characters, so short names (`Podio`, `monday.com`) are not flagged.
 */
const MAX_CORRECT_LENGTH_RATIO = 1.3;
const MIN_CORRECT_LENGTH_LEAD = 10;
const MAX_SINGLE_ANSWER_OPTIONS = 4;

/**
 * What breaks the option rules of a single-answer question beyond its schema: more than 3 wrong options, or a correct
 * option so much longer than the wrong ones that its length gives it away. Null when it meets them.
 */
export function singleAnswerProblem(options: QuizQuestion['options']): string | null {
  if (options.length > MAX_SINGLE_ANSWER_OPTIONS) return 'a single-choice question has at most 3 wrong options';

  const correct = Math.max(...options.filter((option) => option.correct).map((option) => option.label.length));
  const longestWrong = Math.max(...options.filter((option) => !option.correct).map((option) => option.label.length));
  if (correct > longestWrong * MAX_CORRECT_LENGTH_RATIO && correct - longestWrong >= MIN_CORRECT_LENGTH_LEAD) {
    return 'its correct option is far longer than the wrong ones, which gives it away; write options of equal length';
  }

  return null;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function supportText(question: QuizQuestion, blocks: BlockLookup): string {
  return question.supportBlockIds
    .map((id) => blocks.get(id)?.text)
    .filter(Boolean)
    .map((text) => `- ${text}`)
    .join('\n');
}

function questionPrompt(question: QuizQuestion, labels: string[], blocks: BlockLookup): string {
  const kind =
    question.type === 'multiple' ? 'multiple-answer' : question.type === 'true-false' ? 'true/false' : 'single-answer';

  return `SOURCE:\n${supportText(question, blocks)}\n\nQUESTION (${kind}): ${question.prompt}\nOPTIONS:\n${labels.map((label) => `- ${label}`).join('\n')}`;
}

/**
 * The option a chosen label names: the option written exactly so, else the one option it matches once case and spacing
 * are set aside. Null when it names none, or several options that differ only in case or spacing.
 */
function chosenOption(label: string, labels: string[]): number | null {
  const exact = labels.indexOf(label);
  if (exact !== -1) return exact;

  const loose = labels.flatMap((candidate, index) => (normalize(candidate) === normalize(label) ? [index] : []));

  return loose.length === 1 ? loose[0] : null;
}

function sameChoice(chosen: string[], labels: string[], key: ReadonlySet<number>): boolean {
  const options = chosen.map((label) => chosenOption(label, labels));
  if (options.some((option) => option === null)) return false;

  const picked = new Set(options);

  return picked.size === key.size && [...picked].every((option) => key.has(option!));
}

function stepText(text: string): string {
  return normalize(text).replace(/[\s.。!?:;]+$/u, '');
}

/** A failure no retry can mend, which stops the whole check: the budget is spent or the model cannot be used. */
export function stopsChecking(error: unknown): boolean {
  return error instanceof BudgetExceededError || error instanceof ModelConfigError;
}

/** Runs every call to the end, then rejects with the first failure, so no call of a failed batch outlives it. A spent
 * budget or an unusable model wins over a retryable failure, so the run stops instead of starting another batch. */
export async function settledAll<Result>(calls: Array<Promise<Result>>): Promise<Result[]> {
  const settled = await Promise.allSettled(calls);
  const rejected = settled.filter((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected');
  const stopped = rejected.find((outcome) => stopsChecking(outcome.reason));
  if (stopped) throw stopped.reason;
  if (rejected.length) throw rejected[0].reason;

  return settled.map((outcome) => (outcome as PromiseFulfilledResult<Result>).value);
}

/**
 * Whether `step` is the whole of `text` or its start up to the end of a sentence or of a lead-in (`Title: …`,
 * `Title – …`), both normalized.
 */
function isStepOrStart(step: string, text: string): boolean {
  if (step === text) return true;
  if (!step || !text.startsWith(step)) return false;

  const rest = text.slice(step.length);

  return /[.!?…:]$/u.test(step) ? /^\s/u.test(rest) : /^(?:[.!?…:](?:\s|$)|\s[–—]\s)/u.test(rest);
}

/**
 * Checks the source steps a question cites against the order the question gives. Done in code: the source numbers its
 * steps, so no model is needed. The numbered steps it cites must come from one procedure (one page and one numbered
 * list, or one heading path when the steps name no list; no number twice), and each step given must be one of them, whole or cut at the end of a sentence or lead-in, and
 * given once.
 */
export function checkOrdering(
  question: Pick<QuizQuestion, 'orderedSteps' | 'supportBlockIds'>,
  blocks: BlockLookup
): string | null {
  const steps = question.supportBlockIds
    .map((id) => blocks.get(id))
    .filter((block): block is SourceBlock => block?.kind === 'step' && block.stepNumber !== undefined)
    .sort((left, right) => left.stepNumber! - right.stepNumber!);
  const procedure = (block: SourceBlock) =>
    JSON.stringify(
      block.listId === undefined
        ? [block.pageUrl, 'heading', block.headingPath ?? []]
        : [block.pageUrl, 'list', block.listId]
    );
  if (steps.some((block) => procedure(block) !== procedure(steps[0])))
    return 'the numbered source steps it cites come from more than one procedure (more than one numbered list); cite the steps of one list in its order';
  if (steps.some((block, index) => index > 0 && block.stepNumber === steps[index - 1].stepNumber))
    return 'it cites two numbered source steps with the same number';

  const stepTexts = steps.map((block) => stepText(block.text));
  const positions = (question.orderedSteps ?? []).map((step) => {
    const wanted = stepText(step);
    const exact = stepTexts.indexOf(wanted);

    return exact === -1 ? stepTexts.findIndex((text) => isStepOrStart(wanted, text)) : exact;
  });

  if (positions.some((position) => position === -1))
    return 'a step to order is not one of the numbered source steps it cites, whole or cut at the end of a sentence or lead-in';
  if (new Set(positions).size !== positions.length) return 'it gives one numbered source step twice';
  if (positions.some((position, index) => index > 0 && position < positions[index - 1])) {
    return 'the order given differs from the numbered source steps';
  }
  if (positions.length !== stepTexts.length)
    return `it orders ${positions.length} steps where it cites ${stepTexts.length} numbered source steps`;

  return null;
}

/**
 * Checks one question's key. Single, multiple and true/false questions are solved blind three times (in parallel) and
 * pass only when every solve picks exactly the keyed options; their wrong options are then audited for a second correct
 * answer. Ordering is checked in code. Matching, link and text questions carry no key to check.
 */
export async function checkAnswerKey(
  caller: StructuredCaller,
  question: QuizQuestion,
  target: { group: string; index: number },
  blocks: BlockLookup,
  signal?: AbortSignal
): Promise<CheckIssue[]> {
  const where = questionTarget(target.group, target.index);

  if (question.type === 'ordering') {
    const problem = checkOrdering(question, blocks);

    return problem ? [{ target: where, kind: 'wrong-order', reason: problem }] : [];
  }
  if (!KEYED_TYPES.has(question.type)) return [];

  const labels = question.options.map((option) => option.label);
  const key = new Set(question.options.flatMap((option, index) => (option.correct ? [index] : [])));
  const seen = new Set<string>();
  for (const label of labels) {
    const folded = label.trim().replace(/\s+/g, ' ');
    if (seen.has(folded)) {
      return [
        {
          target: where,
          kind: 'ambiguous-option',
          reason: `the label "${label.trim()}" names two options; every option needs its own label`
        }
      ];
    }

    seen.add(folded);
  }
  const wrong = question.options.filter((option) => !option.correct).map((option) => option.label);
  const prompt = questionPrompt(question, labels, blocks);
  const solves = await settledAll(
    Array.from({ length: BLIND_SOLVES }, () =>
      caller.structured({
        role: 'checker',
        system: BLIND_SOLVER_SYSTEM,
        content: [{ type: 'text', text: prompt }],
        schema: ZBlindAnswer,
        signal
      })
    )
  );
  const disagreements = solves.filter((solve) => !sameChoice(solve.chosen, labels, key));
  if (disagreements.length) {
    const reasons = disagreements.map((solve) => `chose ${JSON.stringify(solve.chosen)}: ${solve.reason}`).join('; ');

    return [
      {
        target: where,
        kind: 'wrong-key',
        reason: `${disagreements.length} of ${BLIND_SOLVES} blind solves disagree with the key (${reasons})`
      }
    ];
  }
  if (!wrong.length) return [];

  const audit = await caller.structured({
    role: 'checker',
    system: OPTION_AUDIT_SYSTEM,
    content: [
      { type: 'text', text: `${prompt}\n\nWRONG OPTIONS TO AUDIT:\n${wrong.map((label) => `- ${label}`).join('\n')}` }
    ],
    schema: ZOptionAudit,
    signal
  });
  const auditProblem = incompleteAudit(audit.options, wrong);
  if (auditProblem) throw new Error(`The option audit ${auditProblem}`);

  return audit.options
    .filter((option) => option.alsoCorrect)
    .map((option) => ({
      target: where,
      kind: 'ambiguous-option' as const,
      reason: `"${option.label}" is also correct: ${option.reason}`
    }));
}

/** Why an audit does not answer for exactly the wrong options it was given, one result each; null when it does. */
function incompleteAudit(results: Array<{ label: string }>, wrong: string[]): string | null {
  const audited = results.map((result) => chosenOption(result.label, wrong));
  if (audited.some((option) => option === null)) return 'named an option it was not asked about';
  if (new Set(audited).size !== audited.length) return 'audited an option twice';
  if (audited.length !== wrong.length) return 'left a wrong option unaudited';

  return null;
}

export const ZMatchAnswer = z.object({
  matches: z.array(z.object({ term: z.number().int(), meaning: z.number().int(), reason: z.string() }))
});

export const MATCHING_SOLVER_SYSTEM = [
  'You match terms to their meanings using only the source text given, as a careful learner would.',
  'Give each numbered term the number of the one meaning the source text gives it; use each meaning once.'
].join(' ');

/**
 * Checks term pairs as a matching question: the terms and their meanings, shuffled, are matched blind against the
 * blocks the pairs cite, three times in parallel. Returns, for each pair in order, why it fails (a solve matched its
 * term to another meaning, or to none), or null when every solve matched it.
 */
export async function checkTermPairs(
  caller: StructuredCaller,
  pairs: Array<{ term: string; meaning: string; supportBlockIds: string[] }>,
  blocks: BlockLookup,
  signal?: AbortSignal
): Promise<Array<string | null>> {
  const cited = [...new Set(pairs.flatMap((pair) => pair.supportBlockIds))];
  const source = cited
    .map((id) => blocks.get(id)?.text)
    .filter(Boolean)
    .map((text) => `- ${text}`)
    .join('\n');
  const shown = pairs
    .map((_, index) => index)
    .sort((left, right) => pairs[left].meaning.localeCompare(pairs[right].meaning));
  const prompt = [
    `SOURCE:\n${source}`,
    `TERMS:\n${pairs.map((pair, index) => `${index + 1}. ${pair.term}`).join('\n')}`,
    `MEANINGS:\n${shown.map((pair, at) => `${at + 1}. ${pairs[pair].meaning}`).join('\n')}`
  ].join('\n\n');
  const solves = await settledAll(
    Array.from({ length: BLIND_SOLVES }, () =>
      caller.structured({
        role: 'checker',
        system: MATCHING_SOLVER_SYSTEM,
        content: [{ type: 'text', text: prompt }],
        schema: ZMatchAnswer,
        signal
      })
    )
  );

  return pairs.map((_, index) => {
    const misses = solves.filter((solve) => {
      const matches = solve.matches.filter((entry) => entry.term === index + 1);

      return matches.length !== 1 || shown[matches[0].meaning - 1] !== index;
    });

    return misses.length
      ? `${misses.length} of ${BLIND_SOLVES} blind matches gave the term another meaning or none`
      : null;
  });
}
