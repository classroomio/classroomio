import { browser } from '$app/environment';
import { SITE_ORIGIN } from '$lib/data/site-origin';
import type { MetaTagsProps } from 'svelte-meta-tags';

export const prerender = true;

export async function load({ data, url, fetch }) {
  let stars = data.stars;

  if (browser) {
    try {
      const response = await fetch('/api/github-stars');

      if (response.ok) {
        const payload = (await response.json()) as { stars?: unknown };

        if (typeof payload.stars === 'number' && payload.stars > 0) {
          stars = payload.stars;
        }
      }
    } catch {}
  }

  return {
    stars,
    baseMetaTags: getBaseMetaTags(url),
    url: url.pathname
  };
}

const DEFAULT_META_TITLE = 'Customer education platform to train every customer at scale | ClassroomIO';
const DEFAULT_META_DESCRIPTION =
  'ClassroomIO is a customer education platform. Build training once, enroll every customer and sync results to your CRM.';
const DEFAULT_OG_IMAGE_URL = `${SITE_ORIGIN}/og/classroomio.png`;
const DEFAULT_OG_IMAGE_ALT =
  'ClassroomIO, the intelligent customer education platform: stop training every customer one by one, with a Start for free button above the Learning Paths screen';
const DEFAULT_OG_IMAGE_WIDTH = 1200;
const DEFAULT_OG_IMAGE_HEIGHT = 630;

function getBaseMetaTags(url: URL) {
  const canonicalUrl = new URL(url.pathname, SITE_ORIGIN).href;

  const metatags = Object.freeze({
    title: DEFAULT_META_TITLE,
    description: DEFAULT_META_DESCRIPTION,
    canonical: canonicalUrl,
    openGraph: {
      type: 'website',
      url: canonicalUrl,
      locale: 'en_US',
      title: DEFAULT_META_TITLE,
      description: DEFAULT_META_DESCRIPTION,
      siteName: 'ClassroomIO',
      images: [
        {
          url: DEFAULT_OG_IMAGE_URL,
          alt: DEFAULT_OG_IMAGE_ALT,
          width: DEFAULT_OG_IMAGE_WIDTH,
          height: DEFAULT_OG_IMAGE_HEIGHT,
          secureUrl: DEFAULT_OG_IMAGE_URL,
          type: 'image/png'
        }
      ]
    },
    twitter: {
      handle: '@classroomio',
      site: '@classroomio',
      cardType: 'summary_large_image' as const,
      title: DEFAULT_META_TITLE,
      description: DEFAULT_META_DESCRIPTION,
      image: DEFAULT_OG_IMAGE_URL,
      imageAlt: DEFAULT_OG_IMAGE_ALT
    }
  }) satisfies MetaTagsProps;

  return metatags;
}
