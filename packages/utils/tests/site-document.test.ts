import { describe, expect, it } from 'vitest';

import {
  SITE_MAX_DOCUMENT_BYTES,
  SITE_MAX_NODES,
  ZSitePageDocument,
  collectSiteDocumentAssetIds,
  countSiteDocumentNodes,
  toPublicSitePageDocument
} from '../src/validation/site';
import { buildSiteDocument } from './site-fixtures';

function buildSectionWithBlocks(sectionId: string, blockCount: number) {
  return {
    id: sectionId,
    kind: 'section',
    style: { background: 'none', paddingY: { desktop: 'md' }, width: 'contained' },
    columns: [
      {
        id: `${sectionId}-col`,
        kind: 'column',
        blocks: Array.from({ length: blockCount }, (_, index) => ({
          id: `${sectionId}-b${index}`,
          kind: 'block',
          type: 'eyebrow',
          props: { text: 'x' }
        }))
      }
    ]
  };
}

describe('ZSitePageDocument', () => {
  it('accepts a valid document and counts its nodes', () => {
    const result = ZSitePageDocument.safeParse(buildSiteDocument());

    expect(result.success).toBe(true);
    expect(countSiteDocumentNodes(buildSiteDocument())).toBe(8);
  });

  it('rejects an unknown block type', () => {
    const document = buildSiteDocument();
    (document.sections[0].columns[0].blocks[0] as { type: string }).type = 'carousel-3d';

    expect(ZSitePageDocument.safeParse(document).success).toBe(false);
  });

  it('rejects props that do not match the block type', () => {
    const document = buildSiteDocument();
    (document.sections[1].columns[0].blocks[0] as { props: unknown }).props = { query: { source: 'tag' } };

    expect(ZSitePageDocument.safeParse(document).success).toBe(false);
  });

  it('rejects a variant the block does not have', () => {
    const document = buildSiteDocument();
    document.sections[0].columns[0].blocks[0].variant = 'spiral';

    expect(ZSitePageDocument.safeParse(document).success).toBe(false);
  });

  it('rejects duplicate node ids', () => {
    const document = buildSiteDocument();
    document.sections[1].columns[0].id = 'col-hero';

    expect(ZSitePageDocument.safeParse(document).success).toBe(false);
  });

  it('rejects a layout with the wrong number of tracks', () => {
    const document = buildSiteDocument();
    document.sections[1].layout = { desktop: '1fr 1fr 1fr' };

    expect(ZSitePageDocument.safeParse(document).success).toBe(false);
  });

  it('rejects a page over the node limit', () => {
    const document = {
      version: 1,
      sections: [buildSectionWithBlocks('s1', 100), buildSectionWithBlocks('s2', 100)]
    };

    const result = ZSitePageDocument.safeParse(document);

    expect(SITE_MAX_NODES).toBe(200);
    expect(result.success ? [] : result.error.issues.map((issue) => issue.message)).toContain(
      'A page can have at most 200 nodes'
    );
  });

  it('rejects a page over the size limit', () => {
    const section = buildSectionWithBlocks('s1', 1);
    (section.columns[0].blocks[0] as { type: string }).type = 'html';
    (section.columns[0].blocks[0] as { props: unknown }).props = { html: 'a'.repeat(100_000) };
    const document = {
      version: 1,
      sections: [
        section,
        {
          ...section,
          id: 's2',
          columns: [{ ...section.columns[0], id: 's2c', blocks: [{ ...section.columns[0].blocks[0], id: 's2b' }] }]
        },
        {
          ...section,
          id: 's3',
          columns: [{ ...section.columns[0], id: 's3c', blocks: [{ ...section.columns[0].blocks[0], id: 's3b' }] }]
        }
      ]
    };

    const result = ZSitePageDocument.safeParse(document);

    expect(SITE_MAX_DOCUMENT_BYTES).toBe(262_144);
    expect(result.success ? [] : result.error.issues.map((issue) => issue.message)).toContain(
      'A page can be at most 256 KB'
    );
  });

  it('rejects a link with a disallowed scheme', () => {
    const document = buildSiteDocument();
    const hero = document.sections[0].columns[0].blocks[0] as { props: { buttons: { link: unknown }[] } };
    hero.props.buttons[0].link = { kind: 'url', value: 'javascript:alert(1)' };

    expect(ZSitePageDocument.safeParse(document).success).toBe(false);
  });

  it('collects asset ids from props', () => {
    expect(collectSiteDocumentAssetIds(buildSiteDocument())).toEqual(['7b1f7b4a-5a0d-4d6a-9b84-6a8a8a8a8a8a']);
  });

  it('drops author-only props from the public projection', () => {
    const publicDocument = toPublicSitePageDocument(buildSiteDocument());
    const form = publicDocument.sections[1].columns[1].blocks[0];

    expect(form.props).not.toHaveProperty('notifyEmails');
    expect(form.props).toHaveProperty('fields');
  });
});
