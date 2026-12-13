import { error } from '@sveltejs/kit';
import { getIndustry, INDUSTRY_SLUGS } from '$lib/data/industries';
import { buildPageMetaTags } from '$lib/utils/page-meta';

export const prerender = true;

export function entries() {
  return INDUSTRY_SLUGS.map((slug) => ({ slug }));
}

export function load({ params }) {
  const industry = getIndustry(params.slug);

  if (!industry) {
    error(404, `Industry not found: ${params.slug}`);
  }

  const pageMetaTags = buildPageMetaTags(industry.metaTitle, industry.meta);

  return {
    industry,
    pageMetaTags
  };
}
