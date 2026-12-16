export type WritingTimelinePoint = {
  /** Milliseconds since the student started writing. */
  atMs: number;
  /** Characters in the answer at that moment. */
  chars: number;
};

export type WritingTimelinePaste = {
  atMs: number;
  chars: number;
  /** The pasted text overlaps a matched passage. */
  overlapsMatch?: boolean;
};
