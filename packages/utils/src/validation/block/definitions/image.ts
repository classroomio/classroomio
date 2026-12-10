import * as z from 'zod';

import { defineBlock } from '../definition';

export const IMAGE_BLOCK_FITS = ['cover', 'contain', 'natural'] as const;

export const ZImageBlockData = z.object({
  url: z.url(),
  alt: z.string().max(300).optional(),
  fit: z
    .enum(IMAGE_BLOCK_FITS)
    .optional()
    .describe(
      'cover crops the image to fill a 16:9 frame; contain shows the whole image inside that frame; natural shows the whole image at its own shape, no wider than the column or the file. Omitted means cover.'
    )
});
export type TImageBlockData = z.infer<typeof ZImageBlockData>;
export type TImageBlockFit = (typeof IMAGE_BLOCK_FITS)[number];

export const imageBlock = defineBlock({
  key: 'image',
  dataSchema: ZImageBlockData,
  localizedContent: false,
  media: null,
  toPublicData: (data) => data,
  agentEditableFields: ['url', 'alt', 'fit']
});
