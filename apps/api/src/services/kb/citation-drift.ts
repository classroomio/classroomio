import type { KbPageCitationRow, KbPageFingerprint } from '@cio/db/queries/kb';

type CitationVersion = Pick<KbPageCitationRow, 'citedContentHash' | 'citedBlockHashes' | 'citedAt'>;

export type KbPageDrift = {
  /** Blocks on the page now that are new or different from the version at least one outdated lesson cited. */
  changedBlockIds: string[];
  /** Blocks an outdated lesson cited that are no longer on the page. */
  removedBlockCount: number;
  /** When the earliest outdated lesson cited the page. */
  since: string | null;
};

/** True when the page's blocks changed after the lesson cited it. */
export function isKbPageCitationOutdated(citation: CitationVersion, fingerprint: KbPageFingerprint): boolean {
  return citation.citedContentHash !== fingerprint.contentHash;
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
      if (cited[blockId] !== fingerprint.blockHashes[blockId]) {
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
