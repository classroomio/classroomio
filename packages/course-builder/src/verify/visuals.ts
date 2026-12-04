import { z } from 'zod';

/**
 * The data of a lesson's visual, as a model writes it in step 3 and code draws it: a rule given as cases (a try-it
 * model), a formula with the source's worked example (a challenge) or a whole and its parts. Every word in it is copied
 * from the lesson, and `checkVisual` proves that against the lesson's text before a page is built. A challenge's goals
 * are never part of this data: `formulaGoals` makes them from the checked formula.
 */
const words = (max: number) => z.string().trim().min(1).max(max);
const inputId = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]{0,30}$/)
  .refine((id) => !(id in {}), { message: 'an input may not be named after a built-in property' });

export const VISUAL_LIMITS = {
  name: 80,
  choice: 120,
  outcome: 300,
  role: 300,
  quote: 800,
  expression: 200,
  unit: 20,
  conditions: 3,
  choices: 6,
  cases: 16,
  inputs: 5,
  terms: 6,
  limits: 3,
  parts: 8,
  allParts: 14,
  depth: 3
} as const;

export const ZRuleVisual = z.strictObject({
  kind: z.literal('rule'),
  conditions: z
    .array(
      z.strictObject({
        label: words(VISUAL_LIMITS.name).optional(),
        choices: z.array(words(VISUAL_LIMITS.choice)).min(2).max(VISUAL_LIMITS.choices)
      })
    )
    .min(1)
    .max(VISUAL_LIMITS.conditions),
  /** `when` holds one entry a condition, in their order: the choice the case names, or null when it names none. */
  cases: z
    .array(
      z.strictObject({
        when: z.array(words(VISUAL_LIMITS.choice).nullable()),
        then: words(VISUAL_LIMITS.outcome)
      })
    )
    .min(1)
    .max(VISUAL_LIMITS.cases)
});

export const ZFormulaVisual = z.strictObject({
  kind: z.literal('formula'),
  result: z.strictObject({ label: words(VISUAL_LIMITS.name), unit: words(VISUAL_LIMITS.unit).optional() }),
  /** A toggle is 0 or 1. A range is a slider's ends, both numbers of its quote; without one the input is a number box. */
  inputs: z
    .array(
      z.strictObject({
        id: inputId,
        label: words(VISUAL_LIMITS.name),
        unit: words(VISUAL_LIMITS.unit).optional(),
        toggle: z.boolean().optional(),
        range: z
          .strictObject({ min: z.number().finite(), max: z.number().finite(), quote: words(VISUAL_LIMITS.quote) })
          .optional()
      })
    )
    .min(1)
    .max(VISUAL_LIMITS.inputs),
  /** Inputs whose sum may not pass `max`, a number of the quote. */
  limits: z
    .array(
      z.strictObject({
        inputs: z.array(inputId).min(2).max(VISUAL_LIMITS.inputs),
        max: z.number().finite(),
        quote: words(VISUAL_LIMITS.quote)
      })
    )
    .max(VISUAL_LIMITS.limits)
    .optional(),
  /** The total is the sum of the terms. `expr` uses numbers, input ids, + - * /, parentheses, max(), min(), a % after a number and `cond ? a : b`. */
  terms: z
    .array(
      z.strictObject({
        label: words(VISUAL_LIMITS.choice),
        expr: words(VISUAL_LIMITS.expression),
        quote: words(VISUAL_LIMITS.quote)
      })
    )
    .min(1)
    .max(VISUAL_LIMITS.terms),
  example: z
    .strictObject({
      inputs: z.record(z.string(), z.number().finite()),
      result: z.number().finite(),
      quote: words(VISUAL_LIMITS.quote)
    })
    .optional()
});

export interface TVisualPart {
  name: string;
  role?: string;
  parts?: TVisualPart[];
}

const ZVisualPart: z.ZodType<TVisualPart> = z.lazy(() =>
  z.strictObject({
    name: words(VISUAL_LIMITS.name),
    role: words(VISUAL_LIMITS.role).optional(),
    parts: z.array(ZVisualPart).min(1).max(VISUAL_LIMITS.parts).optional()
  })
);

export const ZPartsVisual = z.strictObject({
  kind: z.literal('parts'),
  whole: words(VISUAL_LIMITS.choice),
  parts: z.array(ZVisualPart).min(1).max(VISUAL_LIMITS.parts)
});

export const ZVisual = z.discriminatedUnion('kind', [ZRuleVisual, ZFormulaVisual, ZPartsVisual]);
export type TVisual = z.infer<typeof ZVisual>;
export type TRuleVisual = z.infer<typeof ZRuleVisual>;
export type TFormulaVisual = z.infer<typeof ZFormulaVisual>;
export type TPartsVisual = z.infer<typeof ZPartsVisual>;

/** How a lesson writes numbers: its decimal mark and the mark that groups thousands. */
export interface TNumberStyle {
  decimal: '.' | ',';
  group: string;
}

const COMMA_DECIMAL_LANGUAGES = new Set([
  'fr',
  'de',
  'it',
  'pt',
  'nl',
  'ru',
  'pl',
  'tr',
  'id',
  'da',
  'sv',
  'nb',
  'fi',
  'cs'
]);

/**
 * The number style of a lesson, read from the numbers it writes ("1,339.75", "64,00 €", "7 608"); the locale's usual
 * style when the text shows neither.
 */
export function numberStyle(text: string, locale = 'en'): TNumberStyle {
  const count = (pattern: RegExp) => [...text.matchAll(pattern)].length;
  const dot = count(/\d,\d{3}\.\d/g) + count(/(?<![\d.,])\d+\.\d{1,2}(?!\d|[.,]\d)/g);
  const comma = count(/\d\.\d{3},\d/g) + count(/(?<![\d.,])\d+,\d{1,2}(?!\d|[.,]\d)/g);
  const decimal =
    dot === comma
      ? COMMA_DECIMAL_LANGUAGES.has(locale.slice(0, 2).toLowerCase())
        ? ','
        : '.'
      : dot > comma
        ? '.'
        : ',';
  const other = decimal === '.' ? ',' : '.';
  const spaced = text.match(/\d([ \u00a0\u202f])\d{3}(?!\d)/);
  const marked = (other === ',' ? /\d,\d{3}(?!\d)/ : /\d\.\d{3}(?!\d)/).test(text);
  const group = marked || !spaced ? other : spaced[1];

  return { decimal, group };
}

const NUMBER = /(?<![\p{L}\p{N}])\d+(?:(?:[.,]|[ \u00a0\u202f](?=\d{3}(?!\d)))\d+)*/gu;

/** The value of one written number in a style: thousands groups dropped, the decimal mark read; null when it does not fit. */
function readNumber(token: string, style: TNumberStyle): number | null {
  const other = style.decimal === '.' ? ',' : '.';
  const plain = token
    .replace(/[ \u00a0\u202f]/g, '')
    .replace(other === ',' ? /,(?=\d{3}(?!\d))/g : /\.(?=\d{3}(?!\d))/g, '');
  if (plain.includes(other) || plain.split(style.decimal).length > 2) return null;

  return Number(plain.replace(style.decimal, '.'));
}

/**
 * Every number written in a text, read in the style, with the decimals each is written with. `signed` is the value
 * with its sign: negative when a minus sits right before the digits and does not follow a letter or digit ("−5", but
 * not the dash of "1-10").
 */
export function numbersIn(
  text: string,
  style: TNumberStyle
): Array<{ value: number; signed: number; decimals: number; at: number; length: number }> {
  return [...text.matchAll(NUMBER)].flatMap((match) => {
    const value = readNumber(match[0], style);
    if (value === null) return [];
    const at = match.index ?? 0;
    const fraction = match[0].split(style.decimal)[1] ?? '';
    const negative = /(?:^|[^\p{L}\p{N}])[-\u2212]$/u.test(text.slice(0, at));

    return [{ value, signed: negative ? -value : value, decimals: fraction.length, at, length: match[0].length }];
  });
}

/** A formula term compiled for the page: numbers, `$id` for an input, and operators in postfix order. */
export type TFormulaProgram = Array<number | string>;

/** A term's expression compiled to postfix, with every constant as it is written (before a % scales it). */
export function compileExpression(expr: string): { program: TFormulaProgram; constants: number[]; inputs: string[] } {
  const tokens = expr.match(/\d+(?:\.\d+)?%?|[A-Za-z_]\w*|[-+*/(),?:]|\S/g) ?? [];
  const program: TFormulaProgram = [];
  const constants: number[] = [];
  const inputs: string[] = [];
  let at = 0;
  const peek = () => tokens[at];
  const take = (expected?: string) => {
    const token = tokens[at];
    if (token === undefined || (expected && token !== expected))
      throw new Error(`expected ${expected ?? 'more'} at "${token ?? 'the end'}"`);
    at += 1;
    return token;
  };
  const ternary = (): void => {
    sum();
    if (peek() !== '?') return;
    take('?');
    ternary();
    take(':');
    ternary();
    program.push('?');
  };
  const sum = (): void => {
    product();
    while (peek() === '+' || peek() === '-') {
      const operator = take();
      product();
      program.push(operator);
    }
  };
  const product = (): void => {
    unary();
    while (peek() === '*' || peek() === '/') {
      const operator = take();
      unary();
      program.push(operator);
    }
  };
  const unary = (): void => {
    if (peek() !== '-') return atom();
    take('-');
    unary();
    program.push('neg');
  };
  const atom = (): void => {
    const token = take();
    if (token === '(') {
      ternary();
      take(')');
      return;
    }
    if (/^\d/.test(token)) {
      const written = Number(token.replace('%', ''));
      constants.push(written);
      program.push(token.endsWith('%') ? written / 100 : written);
      return;
    }
    if (token === 'max' || token === 'min') {
      take('(');
      let count = 1;
      ternary();
      while (peek() === ',') {
        take(',');
        ternary();
        count += 1;
      }
      take(')');
      program.push(`${token}:${count}`);
      return;
    }
    if (!/^[A-Za-z_]\w*$/.test(token)) throw new Error(`unknown symbol "${token}"`);
    inputs.push(token);
    program.push(`$${token}`);
  };

  ternary();
  if (at !== tokens.length) throw new Error(`unexpected "${tokens[at]}"`);

  return { program, constants, inputs };
}

/** The value of a compiled term for the given inputs; an input it lacks is 0. */
export function runProgram(program: TFormulaProgram, inputs: Record<string, number>): number {
  const stack: number[] = [];
  const pop = () => stack.pop() ?? 0;
  for (const step of program) {
    if (typeof step === 'number') stack.push(step);
    else if (step.startsWith('$'))
      stack.push(Object.prototype.hasOwnProperty.call(inputs, step.slice(1)) ? inputs[step.slice(1)] : 0);
    else if (step === 'neg') stack.push(-pop());
    else if (step === '?') {
      const otherwise = pop();
      const then = pop();
      stack.push(pop() ? then : otherwise);
    } else if (step.startsWith('max:') || step.startsWith('min:')) {
      const values = stack.splice(stack.length - Number(step.slice(4)));
      stack.push(step.startsWith('max') ? Math.max(...values) : Math.min(...values));
    } else {
      const right = pop();
      const left = pop();
      stack.push(
        step === '+' ? left + right : step === '-' ? left - right : step === '*' ? left * right : left / right
      );
    }
  }

  return stack[0] ?? 0;
}

/** Whether two totals are the same finite number, allowing only floating-point error. */
export function sameTotal(left: number, right: number): boolean {
  return (
    Number.isFinite(left) &&
    Number.isFinite(right) &&
    Math.abs(left - right) <= 1e-9 * Math.max(1, Math.abs(left), Math.abs(right))
  );
}

const flat = (value: string) =>
  value
    .normalize('NFC')
    .replace(/[\u00a0\u202f\u2009\u2007]/g, ' ')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d\u00ab\u00bb]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

const LIST_ITEM = /^\s*(?:[-*\u2022]|\d+[.)])\s+/;
const LABEL_LINE_MAX = 60;

/** A lesson's text read for the checks: its sentences and list items, its lead-in lists, and its number style. */
interface TLessonText {
  flat: string;
  /** Each sentence, and each whole list item and heading. */
  units: string[];
  /** Each paragraph, list item and heading whole. */
  paragraphs: string[];
  /** Each list item and table row whole: the lines that already lay out one entry each. */
  items: string[];
  /** A line ending in ":" with the list items and short label lines right after it. */
  leadIns: string[];
  style: TNumberStyle;
  /** Capitalised words the lesson also writes inside a sentence, so they belong to names. */
  properWords: Set<string>;
}

function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?\u2026])\s+(?=[\p{Lu}\p{N}"'(\u00bf\u00a1])/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function readLesson(text: string, locale?: string): TLessonText {
  const lines = text.split(/\n/).map((line) => line.trim());
  const blocks: Array<{ text: string; item: boolean; heading: boolean }> = [];
  for (const line of lines) {
    if (!line) continue;
    const heading = /^#+\s/.test(line);
    const item = LIST_ITEM.test(line);
    blocks.push({ text: flat(line.replace(/^#+\s+/, '').replace(LIST_ITEM, '')), item, heading });
  }
  const units = blocks.flatMap((block) =>
    block.item || block.heading ? [...new Set([block.text, ...sentencesOf(block.text)])] : sentencesOf(block.text)
  );
  const leadIns: string[] = [];
  blocks.forEach((block, index) => {
    if (block.heading || !block.text.endsWith(':')) return;
    const following: string[] = [];
    for (const next of blocks.slice(index + 1)) {
      const label = !next.item && !next.heading && next.text.length <= LABEL_LINE_MAX && !/[.!?:]$/.test(next.text);
      if (!next.item && !label) break;
      following.push(next.text);
    }
    if (following.length) leadIns.push([block.text, ...following].join(' \n '));
  });
  const properWords = new Set(
    units.flatMap((unit) =>
      [...unit.matchAll(/(?<=[\p{Ll}\p{N},;] )\p{Lu}[\p{L}\p{N}'.-]*/gu)].map((match) => match[0])
    )
  );

  return {
    flat: flat(text),
    units,
    paragraphs: blocks.map((block) => block.text),
    items: blocks.filter((block) => block.item || block.text.startsWith('|')).map((block) => block.text),
    leadIns,
    style: numberStyle(text, locale),
    properWords
  };
}

type Span = [number, number];
const lower = (value: string) => value.toLocaleLowerCase();
const overlaps = (left: Span, right: Span) => left[0] < right[1] && right[0] < left[1];
const distance = (left: Span, right: Span) =>
  overlaps(left, right) ? 0 : Math.max(right[0] - left[1], left[0] - right[1]);
/** How far apart two spans of a text read: first by the clause breaks between them (",", ";" or ":" before a space), then by characters. */
const reach = (text: string, left: Span, right: Span) =>
  (overlaps(left, right)
    ? 0
    : (text.slice(Math.min(left[1], right[1]), Math.max(left[0], right[0])).match(/[,;:](?=\s)/g)?.length ?? 0)) *
    text.length +
  distance(left, right);

/** Where `needle` sits in `hay` as a whole word or name: not touching a letter or digit on either side. */
function spansOf(hay: string, needle: string, caseSensitive: boolean): Span[] {
  const source = caseSensitive ? hay : lower(hay);
  const target = flat(caseSensitive ? needle : lower(needle));
  const found: Span[] = [];
  if (!target) return found;
  for (let at = source.indexOf(target); at >= 0; at = source.indexOf(target, at + 1)) {
    const before = source.slice(0, at);
    const after = source.slice(at + target.length);
    if (/[\p{L}\p{N}]$/u.test(before) || /^[\p{L}\p{N}]/u.test(after)) continue;
    found.push([at, at + target.length]);
  }

  return found;
}

/** Runs of two or more capitalised words in a text, a name the lesson writes; a sentence's first word only when it is a proper word. */
function titleRuns(hay: string, properWords: Set<string>): Span[] {
  return [...hay.matchAll(/\p{Lu}[\p{L}\p{N}'.-]*(?: \p{Lu}[\p{L}\p{N}'.-]*)+/gu)].flatMap((match): Span[] => {
    let start = match.index ?? 0;
    const end = start + match[0].length;
    const opening = start === 0 || /[.!?:]\s*$/.test(hay.slice(0, start));
    const first = match[0].split(' ')[0];
    if (opening && !properWords.has(first)) start += first.length + 1;

    return match[0].slice(start - (match.index ?? 0)).includes(' ') ? [[start, end]] : [];
  });
}

/**
 * Where a name stands on its own in a text: whole words, and not inside a longer name, which is a longer name of the
 * same visual or a run of capitalised words the lesson writes.
 */
function standalone(hay: string, name: string, longer: string[], lesson: TLessonText, caseSensitive = false): Span[] {
  const outer = [
    ...longer
      .filter((other) => other.length > name.length && lower(other).includes(lower(name)))
      .flatMap((other) => spansOf(hay, other, false)),
    ...titleRuns(hay, lesson.properWords)
  ];

  return spansOf(hay, name, caseSensitive).filter(
    (span) =>
      !outer.some((around) => around[0] <= span[0] && span[1] <= around[1] && around[1] - around[0] > span[1] - span[0])
  );
}

/** Problems with a name that must be word for word in the lesson, on its own. */
function nameProblems(what: string, name: string, longer: string[], lesson: TLessonText): string[] {
  if (!spansOf(lesson.flat, name, true).length) return [`${what} "${name}" is not word for word in the lesson`];
  if (lesson.units.some((unit) => standalone(unit, name, longer, lesson, true).length)) return [];
  const around = [
    ...longer.filter((other) => other !== name && other.includes(name)),
    ...lesson.units.flatMap((unit) =>
      titleRuns(unit, lesson.properWords)
        .map(([start, end]) => unit.slice(start, end))
        .filter((run) => spansOf(run, name, true).length)
    )
  ];

  return [`${what} "${name}" appears in the lesson only inside a longer name ("${around[0] ?? '?'}")`];
}

const quoted = (value: string) => `"${value.length > 60 ? `${value.slice(0, 57)}...` : value}"`;

/** The sentences or list items holding a quote word for word (or paragraphs, for a worked example); problems when there is none. */
function quotedUnits(
  what: string,
  quote: string,
  lesson: TLessonText,
  within: 'units' | 'paragraphs' = 'units'
): { units: string[]; problems: string[] } {
  const units = lesson[within].filter((unit) => unit.includes(flat(quote)));
  if (units.length) return { units, problems: [] };

  return {
    units,
    problems: [
      lesson.flat.includes(flat(quote))
        ? `${what} ${quoted(quote)} runs across more than one ${within === 'units' ? 'sentence or list item' : 'paragraph'}`
        : `${what} ${quoted(quote)} is not word for word in the lesson`
    ]
  };
}

function ruleProblems(rule: TRuleVisual, lesson: TLessonText): string[] {
  const problems: string[] = [];
  if (rule.conditions.length < 2)
    problems.push(
      "a rule needs two or more conditions, each with its own choices; with one condition the lesson's own list already says it"
    );
  const choices = rule.conditions.flatMap((condition) => condition.choices);
  const names = [...choices, ...rule.conditions.flatMap((condition) => (condition.label ? [condition.label] : []))];
  if (new Set(choices.map(lower)).size !== choices.length) problems.push('two choices have the same name');
  for (const condition of rule.conditions) {
    if (condition.label) problems.push(...nameProblems('the condition', condition.label, names, lesson));
    for (const choice of condition.choices) problems.push(...nameProblems('the choice', choice, names, lesson));
  }
  rule.conditions.forEach((condition, index) => {
    for (const choice of condition.choices)
      if (!rule.cases.some((entry) => entry.when[index] === choice))
        problems.push(
          `the choice "${choice}" is named by no case, so the page would say the lesson is silent where it may not be`
        );
  });

  rule.cases.forEach((entry, index) => {
    const label = `case ${index + 1}`;
    if (entry.when.length !== rule.conditions.length) {
      problems.push(`${label}: "when" needs one entry for each of the ${rule.conditions.length} conditions`);
      return;
    }
    const named = entry.when.flatMap((choice, condition) => (choice === null ? [] : [{ choice, condition }]));
    if (!named.length) problems.push(`${label}: it names no choice`);
    const unknown = named.filter(({ choice, condition }) => !rule.conditions[condition].choices.includes(choice));
    if (unknown.length) {
      problems.push(
        ...unknown.map(({ choice, condition }) => `${label}: "${choice}" is not a choice of condition ${condition + 1}`)
      );
      return;
    }
    if (/\p{L}/u.test(entry.then) && choices.some((choice) => spansOf(choice, entry.then, false).length))
      problems.push(`${label}: its outcome is only a choice's name`);
    if (!lesson.flat.includes(flat(entry.then))) {
      problems.push(`${label}: the outcome ${quoted(entry.then)} is not word for word in the lesson`);
      return;
    }

    const verdicts = lesson.units.flatMap((unit) =>
      spansOf(unit, entry.then, true).map((outcome) => {
        const nearer: string[] = [];
        for (const { choice, condition } of named) {
          const nearest = (name: string) =>
            Math.min(Infinity, ...standalone(unit, name, names, lesson).map((span) => reach(unit, span, outcome)));
          const own = nearest(choice);
          if (own === Infinity) return null;
          const rival = rule.conditions[condition].choices.find((other) => other !== choice && nearest(other) <= own);
          if (rival) nearer.push(`the outcome sits nearer to "${rival}" than to "${choice}"`);
        }

        return nearer;
      })
    );
    if (verdicts.some((verdict) => verdict?.length === 0)) return;
    const near = verdicts.find((verdict) => verdict?.length);
    problems.push(
      near
        ? `${label}: in its sentence ${near[0]}`
        : `${label}: its choices and its outcome are not together in one sentence or list item of the lesson`
    );
  });

  const combinations = rule.conditions.reduce<number[][]>(
    (all, condition) => all.flatMap((picked) => condition.choices.map((_, choice) => [...picked, choice])),
    [[]]
  );
  const conflicts = new Set<string>();
  for (const combination of combinations) {
    const matching = rule.cases
      .map((entry, index) => ({ entry, index }))
      .filter(
        ({ entry }) =>
          entry.when.length === rule.conditions.length &&
          entry.when.every(
            (choice, condition) =>
              choice === null || rule.conditions[condition].choices[combination[condition]] === choice
          )
      );
    const outcomes = new Set(matching.map(({ entry }) => flat(entry.then)));
    if (outcomes.size > 1)
      conflicts.add(
        `cases ${matching.map(({ index }) => index + 1).join(' and ')} give different outcomes for the same situation (${combination.map((choice, condition) => rule.conditions[condition].choices[choice]).join(' + ')})`
      );
  }
  problems.push(...conflicts);

  return problems;
}

/**
 * The written number of a value in a text, if the text states it with the value's sign; by its size alone for a
 * constant of an expression, whose sign the expression writes.
 */
function stated(value: number, text: string, style: TNumberStyle, signed = true) {
  return numbersIn(text, style).find((written) =>
    signed ? sameTotal(written.signed, value) : sameTotal(written.value, Math.abs(value))
  );
}

/** How a sentence writes each calculation it states, by operator: the marks every language shares and the English words. */
const OPERATION_WRITINGS: Record<string, RegExp> = {
  '+': /\+|\b(?:plus|sum of|total of|added to|adds?|increased? by)\b/iu,
  '-': /(?:^|[\s\d)])[-\u2212\u2013](?=[\s\d(])|\b(?:minus|less|subtract(?:ed|s|ing)?|difference of|reduced by|lowered by)\b/iu,
  '*': /\*|\u00d7|\u2715|\u22c5|(?<=\d)\s*[xX]\s*(?=\d)|\b(?:times|multiplied by|multiply|multiplies|product of|twice|double)\b/iu,
  '/': /\/|\u00f7|\b(?:divided by|divide[sd]?|quotient of|over|per)\b/iu
};

/** The calculations a compiled term applies, by operator; a negation is its number's sign, not a calculation. */
function operationsOf(program: TFormulaProgram): string[] {
  const operations = new Set<string>();
  for (const step of program) {
    if (typeof step === 'number' || step === 'neg' || step.startsWith('$')) continue;
    if (step.startsWith('max:') || step.startsWith('min:') || step === '?') continue;
    operations.add(step);
  }

  return [...operations];
}

/**
 * The calculations a term's expression applies that the sentence it cites does not write. A sentence writing none this
 * module reads, in another language's words, is left to the goals check.
 */
function operationProblems(what: string, program: TFormulaProgram, quote: string): string[] {
  const written = new Set(
    Object.entries(OPERATION_WRITINGS)
      .filter(([, writing]) => writing.test(quote))
      .map(([operation]) => operation)
  );
  if (!written.size) return [];
  const missing = operationsOf(program).filter((operation) => !written.has(operation));
  if (!missing.length) return [];

  return [
    `${what}: its expression uses ${missing.join(', ')} where the sentence it cites writes only ${[...written].join(', ')}`
  ];
}

function formulaProblems(formula: TFormulaVisual, lesson: TLessonText): string[] {
  const problems: string[] = [];
  const style = lesson.style;
  const ids = formula.inputs.map((input) => input.id);
  const labels = [
    ...formula.inputs.map((input) => input.label),
    ...formula.terms.map((term) => term.label),
    formula.result.label
  ];
  if (new Set(ids).size !== ids.length) problems.push('two inputs have the same id');
  if (new Set(formula.inputs.map((input) => lower(input.label))).size !== formula.inputs.length)
    problems.push('two inputs have the same label');
  problems.push(...nameProblems('the result', formula.result.label, labels, lesson));
  for (const unit of [formula.result.unit, ...formula.inputs.map((input) => input.unit)])
    if (unit && !lesson.flat.includes(flat(unit))) problems.push(`the unit "${unit}" is not in the lesson`);

  for (const input of formula.inputs) {
    problems.push(...nameProblems('the input', input.label, labels, lesson));
    if (input.toggle && input.range) problems.push(`the input "${input.label}": a toggle has no range`);
    if (!input.range) continue;
    const found = quotedUnits(`the range of "${input.label}"`, input.range.quote, lesson);
    problems.push(...found.problems);
    if (input.range.min >= input.range.max) problems.push(`the range of "${input.label}" is empty`);
    for (const end of [input.range.min, input.range.max])
      if (!stated(end, input.range.quote, style))
        problems.push(`the range of "${input.label}": the number ${end} is not in its quote`);
  }
  for (const limit of formula.limits ?? []) {
    problems.push(...quotedUnits('a limit', limit.quote, lesson).problems);
    for (const id of limit.inputs) if (!ids.includes(id)) problems.push(`a limit uses the unknown input ${id}`);
    if (!stated(limit.max, limit.quote, style)) problems.push(`a limit: the number ${limit.max} is not in its quote`);
  }

  const used = new Set<string>();
  const programs: TFormulaProgram[] = [];
  for (const term of formula.terms) {
    const label = `the term "${term.label}"`;
    const found = quotedUnits(`${label}: its quote`, term.quote, lesson);
    problems.push(...found.problems);
    if (found.units.length && !found.units.some((unit) => standalone(unit, term.label, labels, lesson).length))
      problems.push(`${label}: its label is not in the sentence it cites`);
    else if (!found.units.length) problems.push(...nameProblems('the term', term.label, labels, lesson));
    let compiled: ReturnType<typeof compileExpression>;
    try {
      compiled = compileExpression(term.expr);
    } catch (error) {
      problems.push(
        `${label}: its expression does not read (${error instanceof Error ? error.message : String(error)})`
      );
      continue;
    }
    programs.push(compiled.program);
    problems.push(...operationProblems(label, compiled.program, flat(term.quote)));
    for (const constant of compiled.constants)
      if (constant !== 0 && !stated(constant, term.quote, style, false))
        problems.push(`${label}: the number ${constant} is not in the sentence it cites`);
    for (const id of compiled.inputs) {
      if (!ids.includes(id)) problems.push(`${label}: it uses the unknown input ${id}`);
      used.add(id);
    }
  }
  for (const id of ids) if (!used.has(id)) problems.push(`the input ${id} is used by no term`);

  const example = formula.example;
  if (!example)
    return [...problems, 'there is no worked example from the lesson: a calculator is never built without one'];

  const found = quotedUnits('the worked example', example.quote, lesson, 'paragraphs');
  problems.push(...found.problems);
  for (const input of formula.inputs) {
    const value = example.inputs[input.id];
    if (value === undefined) {
      problems.push(`the worked example gives no value for ${input.id}`);
      continue;
    }
    if (input.toggle && value !== 0 && value !== 1)
      problems.push(`the worked example: the toggle ${input.id} must be 0 or 1`);
    if (!input.toggle && !stated(value, example.quote, style))
      problems.push(`the worked example: the number ${value} is not in its quote`);
    if (!spansOf(flat(example.quote), input.label, false).length)
      problems.push(`the worked example does not name the input "${input.label}"`);
    if (input.range && (value < input.range.min || value > input.range.max))
      problems.push(`the worked example puts ${input.id} outside its range`);
  }
  for (const id of Object.keys(example.inputs))
    if (!ids.includes(id)) problems.push(`the worked example gives a value for the unknown input ${id}`);
  for (const limit of formula.limits ?? [])
    if (limit.inputs.reduce((total, id) => total + (example.inputs[id] ?? 0), 0) > limit.max)
      problems.push('the worked example breaks a limit');
  if (!stated(example.result, example.quote, style))
    problems.push(`the worked example: the result ${example.result} is not in its quote`);
  if (programs.length === formula.terms.length) {
    const total = programs.reduce((sum, program) => sum + runProgram(program, example.inputs), 0);
    if (!sameTotal(total, example.result))
      problems.push(
        `the formula does not reproduce the worked example: it gives ${Number(total.toFixed(9))} where the lesson says ${example.result}`
      );
  }
  if (!problems.length && !formulaGoals(formula, writtenFormat(formula, style).decimals).length)
    problems.push(
      'no two goals can be made from the worked example by changing one or two inputs within their ranges and limits'
    );

  return problems;
}

function writtenFormat(
  formula: TFormulaVisual,
  style: TNumberStyle
): TNumberStyle & { decimals: number; unitBefore: boolean } {
  const quote = flat(formula.example?.quote ?? '');
  const result = formula.example?.result;
  const written =
    result === undefined
      ? undefined
      : numbersIn(quote, style).find((number) => sameTotal(number.value, Math.abs(result)));
  const unit = formula.result.unit ? flat(formula.result.unit) : '';

  return {
    ...style,
    decimals: written?.decimals ?? 0,
    unitBefore: !!written && !!unit && quote.slice(0, written.at).trimEnd().endsWith(unit)
  };
}

/**
 * How a calculator writes its numbers: the lesson's style, as many decimals as the lesson writes the worked example's
 * result with, and whether the result's unit comes before the number there.
 */
export function formulaFormat(
  formula: TFormulaVisual,
  lesson: { text: string; locale?: string }
): TNumberStyle & { decimals: number; unitBefore: boolean } {
  return writtenFormat(formula, numberStyle(lesson.text, lesson.locale));
}

function flatParts(
  parts: TVisualPart[],
  parent: TVisualPart | null = null,
  depth = 1
): Array<{ part: TVisualPart; parent: TVisualPart | null; depth: number }> {
  return parts.flatMap((part) => [{ part, parent, depth }, ...flatParts(part.parts ?? [], part, depth + 1)]);
}

function partsProblems(visual: TPartsVisual, lesson: TLessonText): string[] {
  const problems: string[] = [];
  const all = flatParts(visual.parts);
  const names = all.map(({ part }) => part.name);
  const nested = all.some(({ part }) => part.parts?.length);
  if (!nested && (all.length < 4 || all.some(({ part }) => !part.role)))
    problems.push('parts need nesting, or four or more parts that each have a role');
  if (
    !nested &&
    all.every(
      ({ part }) =>
        part.role &&
        lesson.items.some(
          (item) => item.includes(flat(part.role!)) && standalone(item, part.name, names, lesson).length
        )
    )
  )
    problems.push('the parts are already a list or table in the lesson, one entry each: a page would only repeat it');
  if (all.length < 2) problems.push('a whole needs two or more parts');
  if (all.length > VISUAL_LIMITS.allParts) problems.push(`at most ${VISUAL_LIMITS.allParts} parts`);
  if (all.some(({ depth }) => depth > VISUAL_LIMITS.depth))
    problems.push(`parts nest at most ${VISUAL_LIMITS.depth} deep`);
  if (new Set(names.map(lower)).size !== names.length) problems.push('two parts have the same name');
  problems.push(...nameProblems('the whole', visual.whole, [visual.whole, ...names], lesson));

  for (const { part, parent } of all) {
    problems.push(...nameProblems('the part', part.name, names, lesson));
    if (part.role) {
      const role = flat(part.role);
      const others = all.filter((entry) => entry.part !== part && entry.part.role);
      const carried = others.find(
        (entry) => flat(entry.part.role!).includes(role) || role.includes(flat(entry.part.role!))
      );
      if (carried) problems.push(`the role of "${part.name}" is the role of "${carried.part.name}"`);
      if (!lesson.flat.includes(role)) problems.push(`the role of "${part.name}" is not word for word in the lesson`);
      else {
        const verdicts = lesson.units.flatMap((unit) => {
          const at = unit.indexOf(role);
          if (at < 0) return [];
          const span: Span = [at, at + role.length];
          const reach = (name: string, outside = false) =>
            Math.min(
              Infinity,
              ...standalone(unit, name, names, lesson)
                .filter((found) => !outside || !overlaps(found, span))
                .map((found) => distance(found, span))
            );
          const own = reach(part.name);
          if (own === Infinity) return ['absent'];
          const rival = names.find((name) => name !== part.name && reach(name, true) < own);

          return [own === 0 || !rival ? 'ok' : rival];
        });
        if (!verdicts.includes('ok')) {
          const rival = verdicts.find((verdict) => verdict !== 'absent');
          problems.push(
            rival
              ? `the role of "${part.name}" belongs to "${rival}" in its sentence`
              : `"${part.name}" and its role are not together in one sentence or list item of the lesson`
          );
        }
      }
    }
    if (!parent) continue;
    const parentForms = [parent.name, `${parent.name}s`, parent.name.replace(/s$/i, '')];
    const together = [...lesson.units, ...lesson.leadIns].some(
      (unit) =>
        standalone(unit, part.name, names, lesson).length &&
        parentForms.some((form) => standalone(unit, form, names, lesson).length)
    );
    if (!together) problems.push(`"${part.name}" never appears with its parent "${parent.name}" in the lesson`);
  }

  return problems;
}

/**
 * What is wrong with a visual against the text of the lesson it shows, worded for the model that wrote it; empty when
 * it may be built. Every name, choice, outcome and role must be word for word in the lesson, on its own and not only
 * inside a longer name; a case's choices and outcome, and a part and its role, must share one sentence or list item,
 * where no other choice or part sits nearer; a formula's numbers must be in the sentences its terms cite and it must
 * reproduce the lesson's worked example exactly. Nothing is repaired: a visual with any problem is not built.
 */
export function checkVisual(visual: unknown, lesson: { text: string; locale?: string }): string[] {
  const parsed = ZVisual.safeParse(visual);
  if (!parsed.success)
    return parsed.error.issues.map((issue) => `${issue.path.join('.') || 'visual'}: ${issue.message}`);

  const text = readLesson(lesson.text, lesson.locale);
  const problems =
    parsed.data.kind === 'rule'
      ? ruleProblems(parsed.data, text)
      : parsed.data.kind === 'formula'
        ? formulaProblems(parsed.data, text)
        : partsProblems(parsed.data, text);

  return [...new Set(problems)];
}

/** A goal on a calculator: inputs to change from the worked example, and the total they give. */
export interface TFormulaGoal {
  inputs: Record<string, number>;
  changed: string[];
  total: number;
}

export const FORMULA_MAX_GOALS = 3;
export const FORMULA_MIN_GOALS = 2;

/** How many decimal places a number needs, an exponent counted (1e-7 needs 7). */
export function decimalsOf(value: number): number {
  if (Number.isInteger(value)) return 0;
  const [digits, exponent] = String(value).split('e');

  return Math.max(0, (digits.split('.')[1] ?? '').length - Number(exponent ?? 0));
}

/** The values worth trying for one input, nearest to the worked example first. */
function candidates(input: TFormulaVisual['inputs'][number], value: number): number[] {
  if (input.toggle) return [1 - value];
  if (input.range) {
    const { min, max } = input.range;
    const round = (next: number) => Number(next.toFixed(decimalsOf(value)));
    return [max, min, round((value + max) / 2), round((value + min) / 2)].filter((next) => next !== value);
  }
  const magnitude =
    Math.abs(value) >= 10 ? 10 ** Math.floor(Math.log10(Math.abs(value))) / 2 : Number.isInteger(value) ? 1 : 0.5;
  const steps = [1, -1, 2, -2, 3, -3].map((times) => Number((value + times * magnitude).toFixed(decimalsOf(value))));

  return steps.filter((next) => next !== value && (value < 0 || next >= 0));
}

/**
 * Two or three goals made from a checked formula: totals the learner reaches from the worked example by changing one
 * input, or two when one-input goals run short, or another value of one input when those run short too, inside every
 * range and limit and written exactly in `decimals` places, each total different from the example and from each
 * other. Empty when the formula has no worked example.
 */
export function formulaGoals(formula: TFormulaVisual, decimals: number): TFormulaGoal[] {
  const example = formula.example;
  if (!example) return [];

  const programs = formula.terms.map((term) => compileExpression(term.expr).program);
  const totalOf = (inputs: Record<string, number>) =>
    programs.reduce((sum, program) => sum + runProgram(program, inputs), 0);
  const allowed = (inputs: Record<string, number>) =>
    (formula.limits ?? []).every((limit) => limit.inputs.reduce((sum, id) => sum + (inputs[id] ?? 0), 0) <= limit.max);
  const exact = (total: number) => sameTotal(Math.round(total * 10 ** decimals) / 10 ** decimals, total);
  const goals: TFormulaGoal[] = [];
  const add = (changes: Record<string, number>) => {
    const inputs = { ...example.inputs, ...changes };
    const total = totalOf(inputs);
    if (
      !allowed(inputs) ||
      !exact(total) ||
      sameTotal(total, example.result) ||
      goals.some((goal) => sameTotal(goal.total, total))
    )
      return false;
    goals.push({ inputs, changed: Object.keys(changes), total });
    return true;
  };

  for (const input of formula.inputs) {
    if (goals.length >= FORMULA_MAX_GOALS) break;
    candidates(input, example.inputs[input.id]).some((value) => add({ [input.id]: value }));
  }
  for (const [first, second] of formula.inputs.flatMap((one, index) =>
    formula.inputs.slice(index + 1).map((two) => [one, two] as const)
  )) {
    if (goals.length >= FORMULA_MAX_GOALS) break;
    candidates(first, example.inputs[first.id]).some((one) =>
      candidates(second, example.inputs[second.id]).some((two) => add({ [first.id]: one, [second.id]: two }))
    );
  }
  for (const input of formula.inputs)
    for (const value of candidates(input, example.inputs[input.id])) {
      if (goals.length >= FORMULA_MIN_GOALS) break;
      add({ [input.id]: value });
    }

  return goals.length >= FORMULA_MIN_GOALS ? goals : [];
}
