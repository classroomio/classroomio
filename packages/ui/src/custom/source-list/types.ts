export type SourceMatchType = 'identical' | 'minor' | 'paraphrase';

export type SourceListItem = {
  key: string;
  /** Highlight palette index; matches the passages of this source in a `MatchHighlighter`. */
  tone: number;
  title: string;
  subtitle?: string | null;
  /** Share of the checked text this source matches, 0 to 100. */
  percent: number;
  matchedWords: number;
  matchType?: SourceMatchType;
  /** Short extra fact shown with the match type, e.g. that the passages were translated. */
  note?: string | null;
  /** An external page for this source (http or https only), opened in a new tab. */
  href?: string | null;
  /** The viewer may not open this source. */
  locked?: boolean;
  /** Left out of the score by the viewer. */
  excluded?: boolean;
};

export type SourceListLabels = {
  matchTypes: Record<SourceMatchType, string>;
  locked: string;
  exclude: string;
  include: string;
  excluded: string;
  empty: string;
  words: (count: number) => string;
  /** Accessible name of the link to a source's external page. */
  openLink?: string;
};
