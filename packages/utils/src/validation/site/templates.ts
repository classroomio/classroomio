import * as z from 'zod';

import { SITE_STARTER_KIT_IDS } from '../../site-builder/starter-kits';
import { SITE_THEME_PRESETS } from './theme';

export const SITE_TEMPLATE_COPY_MAX_KEYS = 400;

/**
 * Applies a template to the draft. `theme` only swaps the preset and keeps every page and word. `replace` swaps the
 * custom pages and the home page for a starter kit's (or for an empty home page with `blank`); `copy` is the kit's sample
 * text resolved from translation keys in the author's language.
 */
export const ZApplySiteTemplate = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('theme'), preset: z.enum(SITE_THEME_PRESETS) }),
  z.object({
    mode: z.literal('replace'),
    kit: z.union([z.enum(SITE_STARTER_KIT_IDS), z.literal('blank')]),
    copy: z
      .record(z.string().max(120), z.string().max(2000))
      .refine((copy) => Object.keys(copy).length <= SITE_TEMPLATE_COPY_MAX_KEYS, { message: 'Too many copy entries' })
      .default({})
  })
]);
export type TApplySiteTemplate = z.infer<typeof ZApplySiteTemplate>;
