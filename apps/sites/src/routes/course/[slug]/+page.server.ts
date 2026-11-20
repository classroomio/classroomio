import { error } from '@sveltejs/kit';

import { buildSiteViewData } from '$lib/server/page-data';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
  const site = locals.site;

  if (site?.kind !== 'page') error(500, 'Site request was not resolved');

  return buildSiteViewData({ payload: site.payload, org: site.org, origin: site.origin, url, course: site.course });
};
