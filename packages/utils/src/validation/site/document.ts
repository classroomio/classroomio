import * as z from 'zod';

import { ZSiteBlock, toPublicSiteBlockProps } from './blocks/registry';
import { SITE_SECTION_COLUMNS_MAX, ZSiteNodeBase, ZSiteSectionStyle, zSiteResponsive } from './node';

export const SITE_DOCUMENT_VERSION = 1;
export const SITE_MAX_NODES = 200;
export const SITE_MAX_DOCUMENT_BYTES = 256 * 1024;

const SITE_LAYOUT_REGEX = /^\d+(?:\.\d+)?fr(?: \d+(?:\.\d+)?fr)*$/;

export const ZSiteColumn = ZSiteNodeBase.extend({
  kind: z.literal('column'),
  blocks: z.array(ZSiteBlock).max(SITE_MAX_NODES)
});
export type TSiteColumn = z.infer<typeof ZSiteColumn>;

export const ZSiteSection = ZSiteNodeBase.extend({
  kind: z.literal('section'),
  style: ZSiteSectionStyle,
  columns: z.array(ZSiteColumn).min(1).max(SITE_SECTION_COLUMNS_MAX),
  layout: zSiteResponsive(z.string().regex(SITE_LAYOUT_REGEX)).optional()
}).superRefine((section, ctx) => {
  if (!section.layout) return;

  for (const [breakpoint, layout] of Object.entries(section.layout)) {
    if (layout.split(' ').length === section.columns.length) continue;

    ctx.addIssue({
      code: 'custom',
      path: ['layout', breakpoint],
      message: 'Layout must have one track per column'
    });
  }
});
export type TSiteSection = z.infer<typeof ZSiteSection>;

function* walkNodeIds(sections: TSiteSection[]) {
  for (const section of sections) {
    yield section.id;

    for (const column of section.columns) {
      yield column.id;

      for (const block of column.blocks) yield block.id;
    }
  }
}

/**
 * Counts sections, columns and blocks.
 */
export function countSiteDocumentNodes(document: { sections: TSiteSection[] }): number {
  return Array.from(walkNodeIds(document.sections)).length;
}

/**
 * Size of the document as stored JSON, in bytes.
 */
export function getSiteDocumentByteSize(document: unknown): number {
  return new TextEncoder().encode(JSON.stringify(document)).length;
}

export const ZSitePageDocument = z
  .object({
    version: z.literal(SITE_DOCUMENT_VERSION),
    sections: z.array(ZSiteSection).max(SITE_MAX_NODES)
  })
  .superRefine((document, ctx) => {
    const seenIds = new Set<string>();
    let nodeCount = 0;

    for (const id of walkNodeIds(document.sections)) {
      nodeCount += 1;

      if (seenIds.has(id)) {
        ctx.addIssue({ code: 'custom', message: `Node id "${id}" is used more than once` });
      }

      seenIds.add(id);
    }

    if (nodeCount > SITE_MAX_NODES) {
      ctx.addIssue({ code: 'custom', message: `A page can have at most ${SITE_MAX_NODES} nodes` });
    }

    if (getSiteDocumentByteSize(document) > SITE_MAX_DOCUMENT_BYTES) {
      ctx.addIssue({ code: 'custom', message: `A page can be at most ${SITE_MAX_DOCUMENT_BYTES / 1024} KB` });
    }
  });
export type TSitePageDocument = z.infer<typeof ZSitePageDocument>;

/**
 * Every asset id a document references, so the API can check each asset belongs to the org and record its usage.
 */
export function collectSiteDocumentAssetIds(document: TSitePageDocument): string[] {
  const assetIds = new Set<string>();

  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);

      return;
    }

    if (value === null || typeof value !== 'object') return;

    for (const [key, child] of Object.entries(value)) {
      if (key === 'assetId' && typeof child === 'string') {
        assetIds.add(child);

        continue;
      }

      visit(child);
    }
  };

  visit(document.sections);

  return [...assetIds];
}

/**
 * Projects a document for anonymous visitors by dropping author-only block props.
 */
export function toPublicSitePageDocument(document: TSitePageDocument): TSitePageDocument {
  return {
    ...document,
    sections: document.sections.map((section) => ({
      ...section,
      columns: section.columns.map((column) => ({
        ...column,
        blocks: column.blocks.map((block) => ({
          ...block,
          props: toPublicSiteBlockProps(block.type, block.props as Record<string, unknown>)
        })) as TSiteColumn['blocks']
      }))
    }))
  };
}
