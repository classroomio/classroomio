export type MatchHighlight = {
  /** Unique id of this passage; also used to scroll to it. */
  id: string;
  /** Passages with the same group (usually one matched source) light up together. */
  group: string;
  /** UTF-16 offsets into `text`; `start` inclusive, `end` exclusive. */
  start: number;
  end: number;
  /** Index into the highlight palette, usually the source's position in the source list. */
  tone: number;
  /** Drawn as a dotted underline instead of a fill, e.g. when a filter leaves it out of the score. */
  muted?: boolean;
};

export type TextMarkerVariant = 'flag' | 'excluded' | 'paste' | 'paste_match';

export type TextMarker = {
  start: number;
  end: number;
  variant: TextMarkerVariant;
};

export type TextSegment = {
  start: number;
  end: number;
  text: string;
  highlight: MatchHighlight | null;
  isFirstOfHighlight: boolean;
  markers: TextMarkerVariant[];
};
