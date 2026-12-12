import { describe, expect, it } from 'vitest';
import { ZSitePageDocument, type TSitePageDocument } from '@cio/utils/validation/site';

import { describeDraftIssue } from './draft-issues';

describe('describeDraftIssue', () => {
  it('names the block type and the prop that failed', () => {
    const document = {
      version: 1,
      sections: [
        {
          id: 's1',
          kind: 'section',
          style: { background: 'none', paddingY: { desktop: 'md' }, width: 'contained' },
          columns: [
            {
              id: 'c1',
              kind: 'column',
              blocks: [{ id: 'b1', kind: 'block', type: 'heading', props: { level: 9 } }]
            }
          ]
        }
      ]
    } as unknown as TSitePageDocument;
    const result = ZSitePageDocument.safeParse(document);

    expect(result.success).toBe(false);
    expect(describeDraftIssue(document, result.error!)).toBe('heading › level');
  });
});
