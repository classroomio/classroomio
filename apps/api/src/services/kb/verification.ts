import type { KbPageListRow } from '@cio/db/queries/kb';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Returns \`from\` moved forward by \`days\` whole days. */
export function addKbVerificationDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * DAY_MS);
}

/**
 * Why a page needs review. Verification expiry is the only reason today; the sources work adds a
 * "changed in source · used in N lessons" kind.
 */
export type KbPageReviewReason = { kind: 'verification_expired'; since: string };

export function kbPageReviewReasons(kbPage: Pick<KbPageListRow, 'verifiedUntil'>, now: Date): KbPageReviewReason[] {
  if (!kbPage.verifiedUntil || new Date(kbPage.verifiedUntil).getTime() >= now.getTime()) {
    return [];
  }

  return [{ kind: 'verification_expired', since: kbPage.verifiedUntil }];
}
