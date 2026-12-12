import {
  SITE_DOCUMENT_VERSION,
  ZSitePageDocument,
  type TSiteBlockType,
  type TSitePageDocument,
  type TSiteSection,
  type TSiteSectionStyle
} from '../validation/site';

export type TSiteSectionSpacing = 'none' | 'sm' | 'md' | 'lg' | 'xl';

export type TSiteBuilderSectionOptions = {
  id?: string;
  background?: 'none' | 'surface' | 'accent' | 'dark';
  paddingY?: TSiteSectionSpacing;
  paddingYMobile?: TSiteSectionSpacing;
  width?: 'contained' | 'wide' | 'full';
  animation?: TSiteSectionStyle['animation'];
  decoration?: TSiteSectionStyle['decoration'];
  layout?: string;
  anchor?: string;
};

export type TSiteBuilderBlock = {
  id: string;
  kind: 'block';
  type: TSiteBlockType;
  props: Record<string, unknown>;
  variant?: string;
};

export type TSiteBuilderLink = { kind: string; value: string };

export const SITE_LABEL_MAX = 120;
export const SITE_HEADLINE_MAX = 400;
export const SITE_PARAGRAPH_MAX = 2000;

/**
 * Cuts author text to a schema limit so a converted value never fails validation on length alone.
 */
export function clipSiteText(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

/**
 * Builds nodes with deterministic ids (`{prefix}-1`, `{prefix}-2`, ...) so a conversion of the same input always yields the same document.
 */
export function createSiteDocumentBuilder(prefix: string) {
  let sequence = 0;
  const nextId = (kind: string) => `${prefix}-${kind}${++sequence}`;

  const block = (
    type: TSiteBlockType,
    props: Record<string, unknown>,
    options: { id?: string; variant?: string } = {}
  ): TSiteBuilderBlock => ({
    id: options.id ?? nextId('b'),
    kind: 'block',
    type,
    props,
    ...(options.variant === undefined ? {} : { variant: options.variant })
  });

  const section = (columns: TSiteBuilderBlock[][], options: TSiteBuilderSectionOptions = {}) => ({
    id: options.id ?? nextId('s'),
    kind: 'section' as const,
    ...(options.anchor ? { anchor: options.anchor } : {}),
    style: {
      background: options.background ?? ('none' as const),
      paddingY: {
        desktop: options.paddingY ?? ('lg' as const),
        ...(options.paddingYMobile ? { mobile: options.paddingYMobile } : {})
      },
      width: options.width ?? ('contained' as const),
      ...(options.animation ? { animation: options.animation } : {}),
      ...(options.decoration ? { decoration: options.decoration } : {})
    },
    columns: columns.map((blocks) => ({ id: nextId('c'), kind: 'column' as const, blocks })),
    ...(options.layout ? { layout: { desktop: options.layout } } : {})
  });

  const button = (label: string, link: TSiteBuilderLink, variant = 'primary', icon?: string) => ({
    id: nextId('btn'),
    label: clipSiteText(label, SITE_LABEL_MAX),
    link,
    variant,
    ...(icon ? { icon } : {})
  });

  const itemId = (kind: string) => nextId(kind);

  const document = (sections: unknown[]): TSitePageDocument =>
    ZSitePageDocument.parse({ version: SITE_DOCUMENT_VERSION, sections: sections as TSiteSection[] });

  return { block, section, button, itemId, document };
}

export type TSiteDocumentBuilder = ReturnType<typeof createSiteDocumentBuilder>;
