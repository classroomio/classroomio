import { describe, expect, it } from 'vitest';

import { computeKbPageDrift, isKbPageCitationOutdated } from '@api/services/kb/citation-drift';
import { kbPageReviewReasons } from '@api/services/kb/verification';

const fingerprint = {
  contentHash: 'now',
  blockHashes: { intro: 'h1', steps: 'h2-new', added: 'h3' },
  blockOrder: ['intro', 'steps', 'added']
};

describe('kb page citation drift', () => {
  it('treats a citation of the current version as up to date', () => {
    const citation = { citedContentHash: 'now', citedBlockHashes: fingerprint.blockHashes, citedAt: '2026-12-01' };

    expect(isKbPageCitationOutdated(citation, fingerprint)).toBe(false);
    expect(computeKbPageDrift([citation], fingerprint)).toEqual({
      changedBlockIds: [],
      removedBlockCount: 0,
      since: null
    });
  });

  it('lists changed and added blocks in page order and counts removed ones', () => {
    const citation = {
      citedContentHash: 'before',
      citedBlockHashes: { intro: 'h1', steps: 'h2-old', gone: 'h4' },
      citedAt: '2026-12-01T00:00:00.000Z'
    };

    expect(computeKbPageDrift([citation], fingerprint)).toEqual({
      changedBlockIds: ['steps', 'added'],
      removedBlockCount: 1,
      since: '2026-12-01T00:00:00.000Z'
    });
  });

  it('combines several outdated citations and keeps the earliest date', () => {
    const earlier = { citedContentHash: 'a', citedBlockHashes: { intro: 'h0', steps: 'h2-new', added: 'h3' }, citedAt: '2026-11-01' };
    const later = { citedContentHash: 'b', citedBlockHashes: { intro: 'h1', steps: 'h2-old', added: 'h3' }, citedAt: '2026-12-01' };
    const current = { citedContentHash: 'now', citedBlockHashes: fingerprint.blockHashes, citedAt: '2026-12-20' };

    expect(computeKbPageDrift([later, current, earlier], fingerprint)).toEqual({
      changedBlockIds: ['intro', 'steps'],
      removedBlockCount: 0,
      since: '2026-11-01'
    });
  });

  it('adds the outdated lessons reason before an expired verification', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');

    expect(kbPageReviewReasons({ verifiedUntil: '2026-05-01T00:00:00.000Z' }, now, 2)).toEqual([
      { kind: 'lessons_outdated', lessonCount: 2 },
      { kind: 'verification_expired', since: '2026-05-01T00:00:00.000Z' }
    ]);
    expect(kbPageReviewReasons({ verifiedUntil: null }, now, 0)).toEqual([]);
  });
});
