export const BLOCK_KINDS = [
  'heading',
  'paragraph',
  'list',
  'step',
  'table',
  'image',
  'video',
  'code',
  'callout'
] as const;

export type BlockKind = (typeof BLOCK_KINDS)[number];

export interface CorpusBlock {
  /** Stable across re-reads while the text is unchanged: `${pageHash8}-${index}-${textHash8}`. */
  id: string;
  kind: BlockKind;
  text: string;
  /** For steps: the number the source shows. */
  stepNumber?: number;
  /** For steps: the ordered list they were read from, unique to the page. */
  listId?: string;
  imageUrl?: string;
  headingPath: string[];
}

/** A block before it is given its id, which needs the page hash. */
export type BlockDraft = Omit<CorpusBlock, 'id'>;

/**
 * Where a page's material sits on the ladder: 1 documentation, 2 product explanation (the product site, its guides and
 * FAQ), 3 media and files (PDFs, video captions). Rung 4, what the person typed, is never a page.
 */
export type Rung = 1 | 2 | 3;

export const EXCLUSION_REASONS = [
  'obsolete',
  'placeholder',
  'release-notes',
  'pricing',
  'legal-or-company',
  'community',
  'duplicate',
  'other-locale',
  'too-short'
] as const;

export type ExclusionReason = (typeof EXCLUSION_REASONS)[number];

export interface CorpusPage {
  pageId: string;
  url: string;
  title: string;
  path: string[];
  order: number;
  contentHash: string;
  blocks: CorpusBlock[];
  wordCount: number;
  excluded: ExclusionReason | null;
  /** Release notes and pricing stay available for "which name is current" checks but are never taught. */
  referenceOnly: boolean;
  /** The rung of the source the page came from; documentation when absent. */
  rung?: Rung;
}

export interface Corpus {
  locale: string;
  pages: CorpusPage[];
  /** How many pages each exclusion reason removed. */
  excluded: Record<ExclusionReason, number>;
}
