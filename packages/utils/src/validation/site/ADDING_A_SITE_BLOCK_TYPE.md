# Adding a site block type

A site block is one piece of content inside a column of a site page. Its contract lives here, in `@cio/utils`, so the API, the editor and the renderer validate the same props. The Svelte renderer and editor fields live in `@cio/ui`.

## 1. Contract: `blocks/<type>.ts`

```ts
import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLabel } from '../shared';

export const ZSiteQuoteBlockProps = z.object({
  text: ZSiteLabel.optional(),
  author: ZSiteLabel.optional()
});
export type TSiteQuoteBlockProps = z.infer<typeof ZSiteQuoteBlockProps>;

export const siteQuoteBlock = defineSiteBlock({
  key: 'quote',
  category: 'basic',
  plan: 'basic',
  variants: [],
  propsSchema: ZSiteQuoteBlockProps
});
```

- Every prop is optional or defaulted. `propsSchema.parse({})` must succeed: the result is the block's starting props, and the test in `tests/site-blocks.test.ts` fails otherwise.
- Props hold what the author typed, never English sample copy, markup wrappers or classes. A missing text prop renders a localised placeholder. Seeded copy belongs in starter kits.
- Links use `ZSiteLink`, images use `ZSiteImage` (an `assetId` is collected by `collectSiteDocumentAssetIds` so asset ownership and usage are checked), and rich text uses `ZSiteRichHtml` or `ZSiteHeadline`, which the API sanitises with the tag lists in `rich-text.ts`.
- Data blocks store a query (`ZSiteCourseQuery`), never copied titles or prices. Hand-picked ids live in `site_block_item`, not in props.
- `variants` lists the layouts stored on the node as `variant`. A node with an unlisted variant is rejected.
- `plan: 'paid'` is enforced by the API on save, not only in the editor.
- `toPublicProps` removes author-only fields (the form block drops `notifyEmails`). Use it whenever a prop must not reach visitors.

## 2. Register

Export the file from `blocks/index.ts` and add one line to `SITE_BLOCK_DEFINITIONS` in `blocks/registry.ts`. `ZSiteBlock`, `SITE_BLOCK_TYPES` and the document schema pick it up from the registry.

## 3. Renderer and editor

Add the Svelte component and its inspector field descriptors in `@cio/ui`, with a Storybook story for each variant and state.
