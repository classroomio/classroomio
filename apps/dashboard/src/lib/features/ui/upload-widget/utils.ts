import type { UnsplashPhoto } from '@cio/ui/custom/editor';
import { classroomio } from '$lib/utils/services/api';

/** Tells Unsplash a photo was used, as its API guidelines require. Failures never block the pick. */
export function trackUnsplashDownload(photo: UnsplashPhoto) {
  const downloadLocation = photo.links?.download_location;
  if (!downloadLocation) return;

  classroomio.unsplash.download.$post({ json: { downloadLocation } }).catch((error) => {
    console.error('Failed to track Unsplash download', error);
  });
}

export async function queryUnsplash(searchQuery: string) {
  try {
    const response = await classroomio.unsplash.$post({
      json: { searchQuery }
    });

    const result = await response.json();

    if (result.success && result.photos) {
      return result.photos;
    }

    const error = 'error' in result ? result.error : 'Failed to fetch photos from Unsplash';

    throw new Error(error);
  } catch (error) {
    console.error('Error sending fetch request', error);
    throw error;
  }
}
