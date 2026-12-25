import { STATIC_SITE_PAGES } from '$lib/data/site-pages';

const HOME_PATH = '/';
const SITE_NAME = 'ClassroomIO';

/** Adds the site name to a page title unless the title already contains it. */
export function formatPageTitle(title: string): string {
  return title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`;
}

/** Builds a page's title and description tags, with the same text for Open Graph and X link previews. */
export function buildPageMetaTags(title: string, description: string) {
  const pageTitle = formatPageTitle(title);

  return {
    title: pageTitle,
    description,
    openGraph: { title: pageTitle, description },
    twitter: { title: pageTitle, description }
  };
}

/** Returns the tags for a static page listed in STATIC_SITE_PAGES, or undefined for the homepage and unlisted paths. */
export function getSitePageMetaTags(pathname: string) {
  if (pathname === HOME_PATH) return undefined;

  const sitePage = STATIC_SITE_PAGES.find((page) => page.path === pathname);
  if (!sitePage) return undefined;

  return buildPageMetaTags(sitePage.title, sitePage.description);
}
