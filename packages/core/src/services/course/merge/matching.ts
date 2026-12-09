const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec'
];
const BATCH_WORDS = ['batch', 'cohort', 'copy', 'dummy', 'clone', 'duplicate', 'intake', 'class', 'group'];

/** Lower case, punctuation removed, whitespace collapsed. */
export function normalizeTitle(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function isBatchSegment(segment: string): boolean {
  const words = normalizeTitle(segment).split(' ').filter(Boolean);
  if (words.length === 0) return true;

  return words.every(
    (word) => /^\d+(st|nd|rd|th)?$/.test(word) || MONTHS.includes(word) || BATCH_WORDS.includes(word) || word === 'of'
  );
}

/**
 * A course title without the date or batch suffix duplication adds ("Data Analysis - 23rd August",
 * "Data Analysis (copy)", "Copy of Data Analysis"), normalized for comparison.
 */
export function baseCourseTitle(title: string): string {
  let remaining = title.trim().replace(/^copy of\s+/i, '');
  remaining = remaining.replace(/\s*\(([^)]*)\)\s*$/, (match, inner: string) => (isBatchSegment(inner) ? '' : match));

  const segments = remaining.split(/\s+[-–—|:]\s+/);
  while (segments.length > 1 && isBatchSegment(segments[segments.length - 1]!)) segments.pop();

  const words = segments.join(' ').split(/\s+/);
  while (words.length > 1 && isBatchSegment(words[words.length - 1]!)) words.pop();

  return normalizeTitle(words.join(' '));
}

/** Share of the smaller title set found in the other, from 0 to 1. */
export function titleOverlap(first: string[], second: string[]): number {
  return setOverlap(
    new Set(first.map(normalizeTitle).filter(Boolean)),
    new Set(second.map(normalizeTitle).filter(Boolean))
  );
}

/** Share of the smaller set found in the other, from 0 to 1; 0 when either is empty. */
export function setOverlap(firstSet: ReadonlySet<string>, secondSet: ReadonlySet<string>): number {
  const smaller = Math.min(firstSet.size, secondSet.size);
  if (smaller === 0) return 0;

  let shared = 0;
  for (const title of firstSet) if (secondSet.has(title)) shared += 1;

  return shared / smaller;
}

export function editDistance(first: string, second: string): number {
  if (first === second) return 0;
  if (!first.length) return second.length;
  if (!second.length) return first.length;

  let previous = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let row = 1; row <= first.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= second.length; column += 1) {
      const cost = first[row - 1] === second[column - 1] ? 0 : 1;
      current[column] = Math.min(previous[column]! + 1, current[column - 1]! + 1, previous[column - 1]! + cost);
    }
    previous = current;
  }

  return previous[second.length]!;
}

/** True for titles a typo or punctuation apart ("Intoduction" and "Introduction"). */
export function isSimilarTitle(first: string, second: string): boolean {
  const left = normalizeTitle(first);
  const right = normalizeTitle(second);
  if (!left || !right || left === right) return false;
  if (left.replace(/ /g, '') === right.replace(/ /g, '')) return true;

  return Math.min(left.length, right.length) > 3 && editDistance(left, right) <= 2;
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .filter((key) => key !== 'id')
        .sort()
        .map((key) => [key, stableValue((value as Record<string, unknown>)[key])])
    );
  }

  return value;
}

/** A JSON string of `value` that ignores key order and `id` keys, for content comparison. */
export function contentSignature(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

/** Rich-text that renders nothing ("", "<p></p>", whitespace) counts as empty. */
export function isEmptyRichText(value: string | null | undefined): boolean {
  return (
    !value ||
    value
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim() === ''
  );
}

/** Treats a list that is null, missing or empty as the same "nothing". */
export function emptyListToNull(value: unknown): unknown {
  return Array.isArray(value) && value.length === 0 ? null : (value ?? null);
}

/** A `due_by` within two minutes of the course's creation was stamped by duplication, not set by a person. */
export function isDueByStampedByDuplication(dueBy: string | null, courseCreatedAt: string): boolean {
  if (!dueBy) return false;

  const due = new Date(/(Z|[+-]\d\d(:?\d\d)?)$/.test(dueBy) ? dueBy : `${dueBy.replace(' ', 'T')}Z`).getTime();
  const created = new Date(courseCreatedAt).getTime();
  if (Number.isNaN(due) || Number.isNaN(created)) return false;

  return Math.abs(due - created) <= 2 * 60_000;
}
