import { error, fail } from '@sveltejs/kit';

import { submitSiteForm } from '$lib/server/api';
import { buildSiteViewData } from '$lib/server/page-data';
import { toFormSubmission } from '$lib/site/form-fields';

import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
  const site = locals.site;

  if (!site) error(500, 'Site request was not resolved');

  return buildSiteViewData({ payload: site.payload, org: site.org, origin: site.origin, url });
};

export const actions: Actions = {
  submit: async ({ request, url, locals }) => {
    const blockId = url.searchParams.get('block');
    const pageId = locals.site?.payload.page.id;

    if (!blockId || !pageId) return fail(400, { blockId: blockId ?? '', status: 'error' as const });

    const body = toFormSubmission(await request.formData());
    const isSubmitted = await submitSiteForm(pageId, blockId, body, request.headers.get('x-forwarded-for'));

    if (!isSubmitted) return fail(422, { blockId, status: 'error' as const });

    return { blockId, status: 'success' as const };
  }
};
