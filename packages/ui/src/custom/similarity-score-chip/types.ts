export type SimilarityScoreChipLabels = {
  /** Accessible name prefix for the score, e.g. "Similarity". */
  similarity: string;
  /** Shown while the check is queued or running. */
  pending: string;
  failed: string;
  skipped: string;
  /** Accessible name for the manipulation flag count, e.g. "Flags". */
  flags: string;
};
