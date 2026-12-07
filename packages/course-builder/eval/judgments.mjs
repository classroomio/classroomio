import { createHash } from 'node:crypto';

export const STALE_REASON = 'stale: the lesson or its sources changed since it was judged; judge it again';

/** A SHA-256 of the value's JSON, to tell whether a judged input is still the same. */
export function fingerprintOf(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

/**
 * The earlier judge run's verdicts and failures for the lessons outside `selected`, for a run that judges only
 * `selected` again. A verdict is kept only while its stored fingerprint matches the lesson's current one in
 * `fingerprints`; otherwise the lesson is reported as a stale failure. Earlier failures outside `selected` stay failures.
 */
export function retainedJudgments(earlier, selected, fingerprints) {
  const byLesson = {};
  const failed = [];

  for (const [key, verdicts] of Object.entries(earlier.byLesson ?? {})) {
    if (selected.has(key)) continue;

    const stored = earlier.fingerprints?.[key];
    if (stored && stored === fingerprints[key]) byLesson[key] = verdicts;
    else failed.push({ lesson: key, reason: STALE_REASON });
  }

  for (const entry of earlier.failed ?? []) {
    if (selected.has(entry.lesson) || failed.some((known) => known.lesson === entry.lesson)) continue;

    failed.push(entry);
  }

  return { byLesson, failed };
}
