import type { KbPageListRow } from '@cio/db/queries/kb';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Returns \`from\` moved forward by \`days\` whole days. */
export function addKbVerificationDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * DAY_MS);
}

/**
 * Why a page needs review: its verification expired, or it changed after lessons were written from it.
 */
export type KbPageReviewReason =
  | { kind: 'verification_expired'; since: string }
  | { kind: 'lessons_outdated'; lessonCount: number };

export function kbPageReviewReasons(
  kbPage: Pick<KbPageListRow, 'verifiedUntil'>,
  now: Date,
  outdatedLessonCount = 0
): KbPageReviewReason[] {
  const reasons: KbPageReviewReason[] = [];

  if (outdatedLessonCount > 0) {
    reasons.push({ kind: 'lessons_outdated', lessonCount: outdatedLessonCount });
  }

  if (kbPage.verifiedUntil && new Date(kbPage.verifiedUntil).getTime() < now.getTime()) {
    reasons.push({ kind: 'verification_expired', since: kbPage.verifiedUntil });
  }

  return reasons;
}
