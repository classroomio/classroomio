import { SITE_FORM_HONEYPOT_FIELD } from '@cio/utils/validation/site';
import type { SiteFormBinding, SiteFormStatus } from '@cio/ui/custom/site-builder';

import { toFormSubmission } from './form-fields';

interface FormControllerOptions {
  pageId: () => string;
  pathname: () => string;
  redirects: () => Record<string, string>;
  initial?: () => { blockId: string; status: SiteFormStatus } | null;
}

/**
 * Wires the Form block. Without JavaScript the browser posts to the page's `?/submit` action. With it, the submit is
 * a fetch to `/proxy/org-site/forms/:pageId/:blockId`, and the block shows its submitting, success and error states.
 */
export class SiteFormController {
  statuses = $state<Record<string, SiteFormStatus>>({});

  constructor(private options: FormControllerOptions) {
    const initial = options.initial?.();

    if (initial) this.statuses[initial.blockId] = initial.status;
  }

  binding: SiteFormBinding = {
    honeypotName: SITE_FORM_HONEYPOT_FIELD,
    action: (blockId) => `${this.options.pathname()}?/submit&block=${encodeURIComponent(blockId)}`,
    status: (blockId) => this.statuses[blockId] ?? 'idle',
    onSubmit: (blockId, event) => {
      event.preventDefault();
      void this.submit(blockId, event.currentTarget as HTMLFormElement);
    }
  };

  private async submit(blockId: string, form: HTMLFormElement) {
    this.statuses[blockId] = 'submitting';

    try {
      const response = await fetch(`/proxy/org-site/forms/${this.options.pageId()}/${encodeURIComponent(blockId)}`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(toFormSubmission(new FormData(form)))
      });

      if (!response.ok) {
        this.statuses[blockId] = 'error';

        return;
      }

      const redirectHref = this.options.redirects()[blockId];

      if (redirectHref) {
        window.location.assign(redirectHref);

        return;
      }

      this.statuses[blockId] = 'success';
      form.reset();
    } catch {
      this.statuses[blockId] = 'error';
    }
  }
}
