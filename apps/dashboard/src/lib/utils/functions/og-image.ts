const IMAGE_MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif'
};

function getImageMimeType(imageUrl: string): string | undefined {
  const pathname = imageUrl.split(/[?#]/)[0] ?? '';
  const extension = pathname.split('.').pop()?.toLowerCase() ?? '';

  return IMAGE_MIME_BY_EXTENSION[extension];
}

/**
 * Builds the Open Graph image list for a page-level cover image. Returns an empty array when
 * there is no image so the layout keeps the org default. Declares only what is known: the MIME type
 * when the extension reveals it, never dimensions.
 */
export function buildCoverOpenGraphImages(imageUrl: string | null | undefined, alt: string) {
  const url = imageUrl?.trim();
  if (!url) return [];

  return [
    {
      url,
      alt,
      secureUrl: url.startsWith('https://') ? url : undefined,
      type: getImageMimeType(url)
    }
  ];
}
