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
      "cover fills a 16:9 frame (cropping), contain fits the whole image in it, natural keeps the image's own shape up to the column width. Default cover."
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
