import {
  compileExpression,
  formulaFormat,
  formulaGoals,
  runProgram,
  sameTotal,
  type TFormulaVisual,
  type TPartsVisual,
  type TRuleVisual,
  type TVisual,
  type TVisualPart
} from '@cio/course-builder';
import { z } from 'zod';

/**
 * The visual kit: three page kinds drawn from a lesson's checked visual (`checkVisual` in the course builder). A try-it
 * page is a working model of a rule given as cases, a challenge a calculator on a formula with goals code makes from
 * it, and a parts page a whole and its parts stepped through one at a time. Their schemas, labels and sizes live here;
 * `html-pages.ts` compiles them like every other kind.
 */
export const KIT_PAGE_KINDS = ['tryit', 'challenge', 'parts'] as const;
export type TKitPageKind = (typeof KIT_PAGE_KINDS)[number];

export const KIT_TEXT_LIMITS = { name: 120, text: 300, label: 80, unit: 20 } as const;

const name = z.string().trim().min(1).max(KIT_TEXT_LIMITS.name);
const sentence = z.string().trim().min(1).max(KIT_TEXT_LIMITS.text);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const label = z.string().trim().min(1).max(KIT_TEXT_LIMITS.label);
const placeholders = (value: string, keys: string[]) => keys.every((key) => value.includes(`{${key}}`));
const distinct = (values: string[]) =>
  new Set(values.map((value) => value.trim().toLowerCase())).size === values.length;

export const ZKitKindLabels = {
  tryit: z.object({ hint: label, outcome: label, silent: label, cases: label }),
  challenge: z.object({
    hint: label,
    goals: label,
    reached: label.refine((value) => placeholders(value, ['n', 'total'])),
    goalOne: label.refine((value) => placeholders(value, ['input', 'total'])),
    goalTwo: label.refine((value) => placeholders(value, ['input', 'other', 'total'])),
    showMe: label,
    done: label,
    reset: label
  }),
  parts: z.object({
    hint: label,
    previous: label,
    next: label,
    restart: label,
    step: label.refine((value) => placeholders(value, ['n', 'total'])),
    contains: label
  })
} satisfies Record<TKitPageKind, z.ZodTypeAny>;

const OPERATIONS = new Set(['+', '-', '*', '/', 'neg', '?']);
/** A term's program as the page runs it: numbers, `$id` of an input, and the operations `runProgram` knows. */
const ZProgram = z
  .array(z.union([z.number().finite(), z.string().regex(/^(?:\$[A-Za-z_]\w{0,30}|[-+*/?]|neg|(?:max|min):[1-9])$/)]))
  .min(1)
  .max(80);

/** Whether a program leaves exactly one value on the stack, so the page never reads an empty one. */
function balanced(program: Array<number | string>): boolean {
  let depth = 0;
  for (const step of program) {
    const takes =
      typeof step === 'number' || step.startsWith('$')
        ? 0
        : step === 'neg'
          ? 1
          : step === '?'
            ? 3
            : OPERATIONS.has(step)
              ? 2
              : Number(step.slice(4));
    if (depth < takes) return false;
    depth += 1 - takes;
  }

  return depth === 1;
}

const values = z.record(z.string(), z.number().finite());

export const ZKitContent = {
  tryit: z
    .object({
      kind: z.literal('tryit'),
      conditions: z
        .array(
          z.object({
            id,
            label: name.optional(),
            choices: z
              .array(z.object({ id, text: name }))
              .min(2)
              .max(6)
          })
        )
        .min(2)
        .max(3),
      /** `when` holds a choice id a condition, or null when the case holds for every choice of that condition. */
      cases: z
        .array(z.object({ id, when: z.array(id.nullable()), then: sentence }))
        .min(1)
        .max(16)
    })
    .refine(
      (page) => {
        const choices = page.conditions.flatMap((condition) => condition.choices.map((choice) => choice.id));

        return (
          distinct([
            ...page.conditions.map((condition) => condition.id),
            ...choices,
            ...page.cases.map((entry) => entry.id)
          ]) &&
          page.cases.every(
            (entry) =>
              entry.when.length === page.conditions.length &&
              entry.when.some((choice) => choice !== null) &&
              entry.when.every(
                (choice, index) =>
                  choice === null || page.conditions[index].choices.some((option) => option.id === choice)
              )
          )
        );
      },
      {
        message: 'ids must be distinct, and each case names a choice of each condition or null, and at least one choice'
      }
    ),
  challenge: z
    .object({
      kind: z.literal('challenge'),
      result: z.object({
        label: name,
        unit: z.string().trim().min(1).max(KIT_TEXT_LIMITS.unit).optional(),
        unitBefore: z.boolean().optional()
      }),
      /** A slider's `min` and `max` are numbers the lesson states; a number box has none. */
      inputs: z
        .array(
          z.object({
            id: z.string().regex(/^[A-Za-z_]\w{0,30}$/),
            label: name,
            unit: z.string().trim().min(1).max(KIT_TEXT_LIMITS.unit).optional(),
            control: z.enum(['slider', 'number', 'toggle']),
            min: z.number().finite().optional(),
            max: z.number().finite().optional(),
            step: z.number().positive()
          })
        )
        .min(1)
        .max(5),
      limits: z.array(z.object({ inputs: z.array(z.string()).min(2).max(5), max: z.number().finite() })).max(3),
      terms: z
        .array(z.object({ id, label: name, note: sentence.optional(), program: ZProgram }))
        .min(1)
        .max(6),
      example: z.object({ inputs: values, result: z.number().finite() }),
      goals: z
        .array(z.object({ id, inputs: values, changed: z.array(z.string()).min(1).max(2), total: z.number().finite() }))
        .min(2)
        .max(3),
      numbers: z.object({
        decimal: z.enum(['.', ',']),
        group: z.string().max(1),
        decimals: z.number().int().min(0).max(6)
      })
    })
    .refine(
      (page) => {
        const ids = page.inputs.map((input) => input.id);
        const total = (inputs: Record<string, number>) =>
          page.terms.reduce((sum, term) => sum + runProgram(term.program, inputs), 0);
        const allowed = (inputs: Record<string, number>) =>
          ids.every((key) => key in inputs) &&
          page.inputs.every(
            (input) =>
              (input.control !== 'toggle' || inputs[input.id] === 0 || inputs[input.id] === 1) &&
              (input.control !== 'slider' || (inputs[input.id] >= input.min! && inputs[input.id] <= input.max!))
          ) &&
          page.limits.every((limit) => limit.inputs.reduce((sum, key) => sum + inputs[key], 0) <= limit.max);

        return (
          distinct(ids) &&
          page.inputs.every(
            (input) =>
              (input.control === 'slider') ===
              (input.min !== undefined && input.max !== undefined && input.min < input.max)
          ) &&
          page.limits.every((limit) => limit.inputs.every((key) => ids.includes(key))) &&
          page.terms.every(
            (term) =>
              balanced(term.program) &&
              term.program.every(
                (step) => typeof step !== 'string' || !step.startsWith('$') || ids.includes(step.slice(1))
              )
          ) &&
          allowed(page.example.inputs) &&
          sameTotal(total(page.example.inputs), page.example.result) &&
          page.goals.every(
            (goal) =>
              allowed(goal.inputs) &&
              sameTotal(total(goal.inputs), goal.total) &&
              goal.changed.every((key) => ids.includes(key) && goal.inputs[key] !== page.example.inputs[key]) &&
              ids.every((key) => goal.changed.includes(key) || goal.inputs[key] === page.example.inputs[key])
          ) &&
          distinct([...page.goals.map((goal) => goal.id), ...page.terms.map((term) => term.id)])
        );
      },
      {
        message:
          'the formula must reproduce the worked example, and every goal must be the total of its inputs, inside every range and limit, changing only the inputs it names'
      }
    ),
  parts: z
    .object({
      kind: z.literal('parts'),
      whole: name,
      /** In reading order, each part after its parent. */
      parts: z
        .array(z.object({ id, name, role: sentence.optional(), parent: id.optional() }))
        .min(2)
        .max(14)
    })
    .refine(
      (page) =>
        distinct(page.parts.map((part) => part.id)) &&
        page.parts.every(
          (part, index) => !part.parent || page.parts.slice(0, index).some((earlier) => earlier.id === part.parent)
        ),
      { message: 'parts need distinct ids, and each part comes after its parent' }
    )
} satisfies Record<TKitPageKind, z.ZodTypeAny>;

export type TKitContent = { [K in TKitPageKind]: z.infer<(typeof ZKitContent)[K]> }[TKitPageKind];
type TKitData<K extends TKitPageKind> = z.infer<(typeof ZKitContent)[K]> & {
  title: string;
  labels: z.infer<(typeof ZKitKindLabels)[K]>;
};

/** About how many characters a line holds at 360 px, inside a card or button. */
const LINE_CHARS = 34;
const lines = (text: string) => Math.max(1, Math.ceil(text.length / LINE_CHARS));
const sum = (numbers: number[]) => numbers.reduce((total, value) => total + value, 0);

/** A goal as the page words it, with its total written the lesson's way: what `kitPageSizes` measures. */
function goalText(page: TKitData<'challenge'>, goal: TKitData<'challenge'>['goals'][number]): string {
  const labelOf = (key: string) => page.inputs.find((input) => input.id === key)?.label ?? key;

  return (goal.changed.length === 1 ? page.labels.goalOne : page.labels.goalTwo)
    .replace('{input}', labelOf(goal.changed[0]))
    .replace('{other}', labelOf(goal.changed[1] ?? ''))
    .replace('{total}', `${goal.total.toFixed(page.numbers.decimals)} ${page.result.unit ?? ''}`);
}

/** What a kit page's height grows with, in lines at 360 px (an item's padding counts as one), as `pageSizes` reports it. */
export function kitPageSizes(data: TKitData<TKitPageKind> & { kind: TKitPageKind }): Array<[string, number]> {
  if (data.kind === 'tryit') {
    const page = data as TKitData<'tryit'>;
    const choices = page.conditions.flatMap((condition) => condition.choices);
    const longest = Math.max(lines(page.labels.silent), ...page.cases.map((entry) => lines(entry.then)));
    const caseLines = sum(
      page.cases.map(
        (entry) =>
          2 +
          lines(entry.then) +
          lines(
            entry.when
              .flatMap((choice) => choices.filter((option) => option.id === choice).map((option) => option.text))
              .join('  ')
          )
      )
    );

    return [
      [
        'tryit',
        lines(page.title) +
          lines(page.labels.hint) +
          sum(
            page.conditions.map(
              (condition) => (condition.label ? 1 : 0) + sum(condition.choices.map((choice) => 1 + lines(choice.text)))
            )
          ) +
          3 +
          longest +
          1 +
          caseLines
      ]
    ];
  }
  if (data.kind === 'challenge') {
    const page = data as TKitData<'challenge'>;

    return [
      [
        'challenge',
        lines(page.title) +
          lines(page.labels.hint) +
          sum(page.inputs.map((input) => 2 + lines(input.label))) +
          sum(page.terms.map((term) => 2 + lines(term.label) + (term.note ? lines(term.note) : 0))) +
          3 +
          lines(page.result.label) +
          sum(page.goals.map((goal) => 3 + lines(goalText(page, goal)))) +
          4
      ]
    ];
  }
  const page = data as TKitData<'parts'>;

  return [
    [
      'parts',
      lines(page.title) +
        lines(page.labels.hint) +
        2 +
        sum(page.parts.map((part) => 1 + lines(part.name))) +
        6 +
        Math.max(...page.parts.map((part) => lines(part.name) + (part.role ? lines(part.role) : 2)))
    ]
  ];
}

const flatParts = (
  parts: TVisualPart[],
  parent?: string
): Array<{ part: TVisualPart; parent?: string; id: string }> => {
  const entries: Array<{ part: TVisualPart; parent?: string; id: string }> = [];
  const walk = (list: TVisualPart[], above?: string) => {
    for (const part of list) {
      const entry = { part, parent: above, id: `p${entries.length + 1}` };
      entries.push(entry);
      walk(part.parts ?? [], entry.id);
    }
  };
  walk(parts, parent);

  return entries;
};

function tryitContent(visual: TRuleVisual): z.infer<typeof ZKitContent.tryit> {
  const conditions = visual.conditions.map((condition, index) => ({
    id: `c${index + 1}`,
    ...(condition.label ? { label: condition.label } : {}),
    choices: condition.choices.map((text, choice) => ({ id: `c${index + 1}o${choice + 1}`, text }))
  }));

  return {
    kind: 'tryit',
    conditions,
    cases: visual.cases.map((entry, index) => ({
      id: `k${index + 1}`,
      when: entry.when.map((choice, condition) =>
        choice === null ? null : conditions[condition].choices.find((option) => option.text === choice)!.id
      ),
      then: entry.then
    }))
  };
}

function challengeContent(
  visual: TFormulaVisual,
  lesson: { text: string; locale?: string }
): z.infer<typeof ZKitContent.challenge> {
  const format = formulaFormat(visual, lesson);
  const example = visual.example!;
  const goals = formulaGoals(visual, format.decimals);
  const decimals = (value: number) => (Number.isInteger(value) ? 0 : String(value).split('.')[1].length);

  return {
    kind: 'challenge',
    result: {
      label: visual.result.label,
      ...(visual.result.unit ? { unit: visual.result.unit, unitBefore: format.unitBefore } : {})
    },
    inputs: visual.inputs.map((input) => ({
      id: input.id,
      label: input.label,
      ...(input.unit ? { unit: input.unit } : {}),
      control: input.toggle ? 'toggle' : input.range ? 'slider' : 'number',
      ...(input.range ? { min: input.range.min, max: input.range.max } : {}),
      step: input.toggle
        ? 1
        : 10 **
          -Math.max(
            decimals(example.inputs[input.id]),
            ...(input.range ? [decimals(input.range.min), decimals(input.range.max)] : [])
          )
    })),
    limits: (visual.limits ?? []).map((limit) => ({ inputs: limit.inputs, max: limit.max })),
    terms: visual.terms.map((term, index) => ({
      id: `t${index + 1}`,
      label: term.label,
      ...(visual.terms.slice(0, index).some((earlier) => earlier.quote === term.quote) ? {} : { note: term.quote }),
      program: compileExpression(term.expr).program
    })),
    example: { inputs: example.inputs, result: example.result },
    goals: goals.map((goal, index) => ({ id: `g${index + 1}`, ...goal })),
    numbers: {
      decimal: format.decimal,
      group: format.group.trim() ? format.group : format.group ? ' ' : '',
      decimals: format.decimals
    }
  };
}

function partsContent(visual: TPartsVisual): z.infer<typeof ZKitContent.parts> {
  return {
    kind: 'parts',
    whole: visual.whole,
    parts: flatParts(visual.parts).map(({ part, parent, id: partId }) => ({
      id: partId,
      name: part.name,
      ...(part.role ? { role: part.role } : {}),
      ...(parent ? { parent } : {})
    }))
  };
}

/**
 * The page content of a visual that passed `checkVisual` against the lesson: a try-it page for a rule, a challenge
 * for a formula, with the goals `formulaGoals` makes and numbers written the lesson's way, and a parts page.
 */
export function visualPageContent(visual: TVisual, lesson: { text: string; locale?: string }): TKitContent {
  if (visual.kind === 'rule') return tryitContent(visual);
  if (visual.kind === 'formula') return challengeContent(visual, lesson);

  return partsContent(visual);
}

/** The markup of the kit's kinds, as the theme request shows it. */
export const KIT_MARKUP = `tryit (a working model of a rule: pick a choice for each condition and read what the lesson says happens)
  h1.cio-title, p.cio-hint; div.cio-pickers > div.cio-condition[role=group] > p.cio-label (when the lesson names the condition) + div.cio-choices > button.cio-choice[data-choice][aria-pressed]
  div.cio-outcome.cio-card[data-outcome] > p.cio-label + p.cio-outcome-text; [data-silent] when the lesson does not say
  h2.cio-heading; ul.cio-cases > li > button.cio-case[data-case][aria-current] > span.cio-case-when > span.cio-case-choice, then span.cio-case-then

challenge (a calculator on the lesson's formula, opening on its worked example, with goals to reach)
  h1.cio-title, p.cio-hint; div.cio-calc (two columns from 720 px) > div.cio-inputs > div.cio-input[data-input] > label.cio-field-label + div.cio-field > input.cio-num[type=number] or input.cio-slider[type=range] + span.cio-readout, then span.cio-unit; a toggle: label.cio-toggle-row > input.cio-toggle[type=checkbox] + span
  div.cio-breakdown.cio-card > ul.cio-terms > li.cio-term-row[data-row] > span.cio-term-label + span.cio-term-value + p.cio-term-note + div.cio-meter > span.cio-meter-fill[data-sign] (its width set by the page); div.cio-total > span.cio-total-label + span.cio-total-value
  section.cio-goals > h2.cio-heading + p.cio-progress + ol.cio-goal-list > li.cio-goal[data-goal][data-reached] > p.cio-goal-text + span.cio-goal-state (once reached) + button.cio-btn.cio-btn-alt[data-show]
  div.cio-foot > button.cio-btn.cio-btn-alt[data-action=reset]

parts (a whole and its parts, one part at a time)
  h1.cio-title, p.cio-hint; div.cio-parts-layout (two columns from 768 px) > div.cio-tree > p.cio-whole + ul.cio-branch > li > button.cio-part[data-part][aria-current][data-path] + ul.cio-branch (its own parts)
  div.cio-part-card.cio-card[data-detail] > p.cio-counter + h3.cio-part-name + p.cio-path + p.cio-role, or p.cio-label + ul.cio-chips; div.cio-nav > button.cio-btn.cio-btn-alt[data-action=prev] + button.cio-btn[data-action=next|restart]; beside the tree from 768 px, else right under the current part`;
