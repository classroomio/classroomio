/**
 * The gate table of a build comparison, from saved runs only (no requests): per site and variant, groundedness and
 * citation accuracy from the judge, spec conformance after the rewrite, words per lesson and gaps against the control,
 * cost and time of writing and finishing, and the pairwise judge's result when it ran. Writes
 * eval-data/build-report.json, or the file `--out` names.
 * Run: node eval/build-report.mjs --control=sonnet --candidates=haiku [--course=1] [--out=<file>] site …
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isTextBearing, textHtml } from '../dist/index.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (name, fallback) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const control = option('control', 'sonnet');
const candidates = option('candidates', 'haiku').split(',');
const courseNumber = Number(option('course', 1));
const sites = argv.filter((arg) => !arg.startsWith('--'));
const REWRITE_CHECKS = new Set(['fact-cited', 'procedure', 'terms', 'stated']);

const read = (site, variant, name) => {
  const path = join(ROOT, 'eval-data', site, `build-${variant}`, name);

  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
};

function words(lesson) {
  return lesson.blocks
    .filter(isTextBearing)
    .map((block) => textHtml(block).replace(/<[^>]+>/g, ' '))
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;
}

function measure(site, variant) {
  const finished = read(site, variant, `finished-${courseNumber}.json`);
  const written = read(site, variant, `written-${courseNumber}.json`);
  const judged = read(site, variant, `judged-${courseNumber}.json`);
  const cost = read(site, variant, 'cost.json');
  if (!finished || !written) return null;

  const lessons = finished.course.sections.flatMap((section) => section.lessons);
  const conformance = written.conformance?.lessons ?? [];
  const items = conformance.flatMap((entry) => Object.values(entry.stated));
  const step = (name) => cost?.byStep[`${name}-${courseNumber}`] ?? 0;
  const seconds = (name) => cost?.seconds[`${name}-${courseNumber}`] ?? 0;

  return {
    lessons: lessons.length,
    valid: finished.valid,
    groundedness: judged?.score.groundedness ?? null,
    citationAccuracy: judged?.score.citationAccuracy ?? null,
    judgedClaims: judged?.score.claims ?? null,
    judgedLessons: judged?.lessons ?? null,
    judgeFailures: judged?.failed?.length ?? null,
    conformingLessons: conformance.length
      ? conformance.filter((entry) => !entry.failures.some((failure) => REWRITE_CHECKS.has(failure.check))).length /
        conformance.length
      : null,
    itemsStated: items.length ? items.filter((verdict) => verdict === 'yes').length / items.length : null,
    rewritten: written.conformance?.rewritten.length ?? 0,
    wordsPerLesson: Math.round(lessons.reduce((sum, lesson) => sum + words(lesson), 0) / Math.max(1, lessons.length)),
    gaps: finished.gaps.length,
    writeUsd: step('write'),
    finishUsd: step('finish'),
    writerUsd: Object.entries(cost?.byRole ?? {})
      .filter(([key]) => key === `write-${courseNumber}:writer`)
      .reduce((sum, [, value]) => sum + value, 0),
    seconds: seconds('write') + seconds('finish')
  };
}

const round = (value) => (value === null ? null : Number(value.toFixed(3)));
const rows = sites.flatMap((site) => {
  const base = measure(site, control);
  const pairwise = (candidate) => {
    const path = join(ROOT, 'eval-data', site, `pairwise-${control}-${candidate}-${courseNumber}.json`);

    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).summary : null;
  };

  return [control, ...candidates].map((variant) => {
    const row = variant === control ? base : measure(site, variant);
    if (!row) return { site, variant, missing: true };

    const relative =
      variant !== control && base
        ? {
            wordsVsControl: round(row.wordsPerLesson / base.wordsPerLesson),
            gapsVsControl: base.gaps ? round(row.gaps / base.gaps) : row.gaps ? null : 1,
            timeVsControl: base.seconds ? round(row.seconds / base.seconds) : null,
            pairwise: pairwise(variant)
          }
        : {};

    return {
      site,
      variant,
      ...Object.fromEntries(
        Object.entries(row).map(([key, value]) => [key, typeof value === 'number' ? round(value) : value])
      ),
      ...relative
    };
  });
});

writeFileSync(option('out', join(ROOT, 'eval-data', 'build-report.json')), `${JSON.stringify(rows, null, 2)}\n`);
console.table(
  rows.map((row) => ({
    site: row.site,
    variant: row.variant,
    grounded: row.groundedness,
    citations: row.citationAccuracy,
    judged: row.judgeFailures ? `${row.judgedLessons} (${row.judgeFailures} failed)` : row.judgedLessons,
    conforming: row.conformingLessons,
    stated: row.itemsStated,
    words: row.wordsPerLesson,
    gaps: row.gaps,
    writerUsd: row.writerUsd,
    writeUsd: row.writeUsd,
    finishUsd: row.finishUsd,
    seconds: row.seconds,
    winOrTie: row.pairwise?.winOrTie
  }))
);
