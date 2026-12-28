import type { KbPageCitationRow, KbPageFingerprint } from '@cio/db/queries/kb';

type CitationVersion = Pick<KbPageCitationRow, 'citedContentHash' | 'citedBlockHashes' | 'citedAt'> &
  Partial<Pick<KbPageCitationRow, 'citedSourceHash'>>;

export type KbPageDrift = {
  /** Blocks on the page now that are new or different from the version at least one outdated lesson cited. */
  changedBlockIds: string[];
  /** Blocks an outdated lesson cited that are no longer on the page. */
  removedBlockCount: number;
  /** When the earliest outdated lesson cited the page. */
  since: string | null;
};

/**
 * True when the page changed after the lesson cited it. A synced page compares the content hash its source sync
 * recorded, and never flags lessons when its source has "Flag lessons" off; other pages compare their blocks.
 */
export function isKbPageCitationOutdated(citation: CitationVersion, fingerprint: KbPageFingerprint): boolean {
  const { source } = fingerprint;

  if (source && !source.flagLessons) {
    return false;
  }

  if (source?.contentHash && citation.citedSourceHash) {
    return citation.citedSourceHash !== source.contentHash;
  }

  return (
    citation.citedContentHash !== fingerprint.contentHash &&
    citation.citedContentHash !== fingerprint.legacy?.contentHash
  );
}

/** What changed on the page since the outdated citations were made, block by block. */
export function computeKbPageDrift(citations: CitationVersion[], fingerprint: KbPageFingerprint): KbPageDrift {
  const outdated = citations.filter((citation) => isKbPageCitationOutdated(citation, fingerprint));
  const changed = new Set<string>();
  let removedBlockCount = 0;
  let since: string | null = null;

  for (const citation of outdated) {
    const cited = citation.citedBlockHashes ?? {};

    for (const blockId of fingerprint.blockOrder) {
      const citedHash = cited[blockId];
      const isSame =
        citedHash !== undefined &&
        (citedHash === fingerprint.blockHashes[blockId] || citedHash === fingerprint.legacy?.blockHashes[blockId]);
      if (!isSame) {
        changed.add(blockId);
      }
    }

    const removed = Object.keys(cited).filter((blockId) => !(blockId in fingerprint.blockHashes)).length;
    removedBlockCount = Math.max(removedBlockCount, removed);

    if (!since || citation.citedAt < since) {
      since = citation.citedAt;
    }
  }

  const changedBlockIds = fingerprint.blockOrder.filter((blockId) => changed.has(blockId));

  return { changedBlockIds, removedBlockCount, since };
}

/**
 * The changed blocks worth highlighting for readers and editors. Empty when the page was largely rewritten: more
 * than half of its blocks changed, or more than half of the blocks an outdated lesson cited are gone. Highlighting
 * every block then reads as a broken style, so only the "updated" notice shows.
 */
export function kbPageDriftHighlightBlockIds(
  citations: CitationVersion[],
  fingerprint: KbPageFingerprint,
  drift: KbPageDrift
): string[] {
  const isMostlyChanged = drift.changedBlockIds.length * 2 > fingerprint.blockOrder.length;
  const hasReplacedBlocks = citations
    .filter((citation) => isKbPageCitationOutdated(citation, fingerprint))
    .some((citation) => {
      const citedBlockIds = Object.keys(citation.citedBlockHashes ?? {});
      const removedCount = citedBlockIds.filter((blockId) => !(blockId in fingerprint.blockHashes)).length;

      return removedCount * 2 > citedBlockIds.length;
    });

  if (isMostlyChanged || hasReplacedBlocks) {
    return [];
  }

  return drift.changedBlockIds;
}
