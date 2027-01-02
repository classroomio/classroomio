import { describe, expect, it } from 'vitest';

import {
  computeKbPageDrift,
  isKbPageCitationOutdated,
  kbPageDriftHighlightBlockIds
} from '@api/services/kb/citation-drift';
import { kbPageReviewReasons } from '@api/services/kb/verification';

const fingerprint = {
  contentHash: 'now',
  blockHashes: { intro: 'h1', steps: 'h2-new', added: 'h3' },
  blockOrder: ['intro', 'steps', 'added'],
  source: null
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

  it('keeps a citation recorded before heading ids were left out of the fingerprint up to date', () => {
    const withLegacy = {
      ...fingerprint,
      legacy: { contentHash: 'then', blockHashes: { intro: 'h1-old-format', steps: 'h2-new', added: 'h3' } }
    };
    const citation = {
      citedContentHash: 'then',
      citedBlockHashes: withLegacy.legacy.blockHashes,
      citedAt: '2026-12-01'
    };

    expect(isKbPageCitationOutdated(citation, withLegacy)).toBe(false);
    expect(computeKbPageDrift([{ ...citation, citedContentHash: 'other' }], withLegacy).changedBlockIds).toEqual([]);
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
    const earlier = {
      citedContentHash: 'a',
      citedBlockHashes: { intro: 'h0', steps: 'h2-new', added: 'h3' },
      citedAt: '2026-11-01'
    };
    const later = {
      citedContentHash: 'b',
      citedBlockHashes: { intro: 'h1', steps: 'h2-old', added: 'h3' },
      citedAt: '2026-12-01'
    };
    const current = { citedContentHash: 'now', citedBlockHashes: fingerprint.blockHashes, citedAt: '2026-12-20' };

    expect(computeKbPageDrift([later, current, earlier], fingerprint)).toEqual({
      changedBlockIds: ['intro', 'steps'],
      removedBlockCount: 0,
      since: '2026-11-01'
    });
  });

  it('compares a synced page by the content hash its source sync recorded', () => {
    const synced = {
      ...fingerprint,
      source: { provider: 'notion' as const, contentHash: 'notion-v2', flagLessons: true }
    };
    const citedBefore = {
      citedContentHash: 'now',
      citedBlockHashes: {},
      citedSourceHash: 'notion-v1',
      citedAt: '2026-12-01'
    };
    const citedNow = {
      citedContentHash: 'other',
      citedBlockHashes: {},
      citedSourceHash: 'notion-v2',
      citedAt: '2026-12-01'
    };

    expect(isKbPageCitationOutdated(citedBefore, synced)).toBe(true);
    expect(isKbPageCitationOutdated(citedNow, synced)).toBe(false);
    expect(isKbPageCitationOutdated(citedBefore, { ...synced, source: { ...synced.source, flagLessons: false } })).toBe(
      false
    );
  });

  describe('highlighted blocks', () => {
    const page = {
      contentHash: 'now',
      blockHashes: { a: '1', b: '2', c: '3-new', d: '4' },
      blockOrder: ['a', 'b', 'c', 'd'],
      source: null
    };

    function highlights(citedBlockHashes: Record<string, string>) {
      const citation = { citedContentHash: 'before', citedBlockHashes, citedAt: '2026-12-01' };

      return kbPageDriftHighlightBlockIds([citation], page, computeKbPageDrift([citation], page));
    }

    it('highlights the changed blocks of a partial edit', () => {
      expect(highlights({ a: '1', b: '2', c: '3-old', d: '4' })).toEqual(['c']);
    });

    it('highlights nothing when most blocks changed', () => {
      expect(highlights({ a: '1-old', b: '2-old', c: '3-old', d: '4' })).toEqual([]);
    });

    it('highlights nothing when most cited blocks are gone', () => {
      expect(highlights({ a: '1', b: '2', c: '3-old', d: '4', v: '5', w: '6', x: '7', y: '8', z: '9' })).toEqual([]);
    });

    it('highlights nothing for an up-to-date citation', () => {
      expect(highlights(page.blockHashes)).toEqual([]);
    });
  });

  it('adds the outdated lessons reason before an expired verification', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');

    expect(
      kbPageReviewReasons({ verifiedUntil: '2026-05-01T00:00:00.000Z' }, now, { lessonCount: 2, source: 'notion' })
    ).toEqual([
      { kind: 'lessons_outdated', lessonCount: 2, source: 'notion' },
      { kind: 'verification_expired', since: '2026-05-01T00:00:00.000Z' }
    ]);
    expect(kbPageReviewReasons({ verifiedUntil: null }, now, null)).toEqual([]);
  });
});
