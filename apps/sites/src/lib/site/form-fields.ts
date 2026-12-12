import { SITE_FORM_HONEYPOT_FIELD } from '@cio/utils/validation/site';

import type { SiteFormSubmissionBody } from './types';

const CHECKED_VALUE = 'on';

/**
 * Turns a submitted form into the body of `POST /org-site/forms/:pageId/:blockId`. Field names are the block's field
 * ids, a checked checkbox posts `on`, and the honeypot travels beside `fields`, never inside it.
 */
export function toFormSubmission(formData: FormData): SiteFormSubmissionBody {
  const fields: Record<string, string | boolean> = {};
  let honeypot: string | undefined;

  for (const [name, value] of formData.entries()) {
    if (typeof value !== 'string') continue;

    if (name === SITE_FORM_HONEYPOT_FIELD) {
      honeypot = value;

      continue;
    }

    fields[name] = value === CHECKED_VALUE ? true : value;
  }

  return honeypot ? { fields, [SITE_FORM_HONEYPOT_FIELD]: honeypot } : { fields };
}
