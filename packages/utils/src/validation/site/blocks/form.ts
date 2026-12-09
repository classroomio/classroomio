import * as z from 'zod';

import { defineSiteBlock } from '../definition';
import { ZSiteLink } from '../link';
import { ZSiteItemId, ZSiteLabel, ZSiteParagraph } from '../shared';

export const SITE_FORM_FIELD_TYPES = ['text', 'email', 'tel', 'textarea', 'select', 'checkbox'] as const;
export const SITE_FORM_FIELDS_MAX = 12;
export const SITE_FORM_NOTIFY_EMAILS_MAX = 5;

/**
 * A draft may hold a field the author has not finished (no label yet, or a select without options) so autosave keeps
 * working while they type; `isSiteFormFieldComplete` is what blocks publishing it.
 */
export const ZSiteFormField = z.object({
  id: ZSiteItemId,
  type: z.enum(SITE_FORM_FIELD_TYPES),
  label: ZSiteLabel,
  required: z.boolean().default(false),
  options: z.array(ZSiteLabel.min(1)).max(20).optional()
});
export type TSiteFormField = z.infer<typeof ZSiteFormField>;

export function isSiteFormFieldComplete(field: TSiteFormField): boolean {
  if (!field.label.trim()) return false;

  return field.type !== 'select' || (field.options?.length ?? 0) > 0;
}

export const ZSiteFormBlockProps = z
  .object({
    title: ZSiteLabel.optional(),
    text: ZSiteParagraph.optional(),
    fields: z.array(ZSiteFormField).max(SITE_FORM_FIELDS_MAX).default([]),
    submitLabel: ZSiteLabel.optional(),
    successMessage: ZSiteParagraph.optional(),
    redirect: ZSiteLink.optional(),
    notifyEmails: z.array(z.email().max(254)).max(SITE_FORM_NOTIFY_EMAILS_MAX).default([]),
    consentText: ZSiteParagraph.optional()
  })
  .superRefine((props, ctx) => {
    const seenIds = new Set<string>();

    props.fields.forEach((field, index) => {
      if (seenIds.has(field.id)) {
        ctx.addIssue({ code: 'custom', path: ['fields', index, 'id'], message: 'Field ids must be unique' });
      }

      seenIds.add(field.id);
    });
  });
export type TSiteFormBlockProps = z.infer<typeof ZSiteFormBlockProps>;

export const siteFormBlock = defineSiteBlock({
  key: 'form',
  category: 'marketing',
  plan: 'paid',
  variants: [],
  propsSchema: ZSiteFormBlockProps,
  toPublicProps: (props) => Object.fromEntries(Object.entries(props).filter(([key]) => key !== 'notifyEmails'))
});
