import { SITE_ORIGIN } from '$lib/data/site-origin';

const OG_IMAGE_URL = `${SITE_ORIGIN}/og/video.png`;
const OG_IMAGE_ALT = 'Never record course videos again. A video on Slack threads in paper collage.';

export function load() {
  return {
    pageMetaTags: {
      openGraph: {
        images: [
          {
            url: OG_IMAGE_URL,
            alt: OG_IMAGE_ALT,
            width: 1200,
            height: 630,
            secureUrl: OG_IMAGE_URL,
            type: 'image/png'
          }
        ]
      },
      twitter: { image: OG_IMAGE_URL, imageAlt: OG_IMAGE_ALT }
    }
  };
}
