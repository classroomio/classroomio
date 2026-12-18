import type { ImageUploadModalLabels } from '@cio/ui/custom/editor';
import { classroomio } from '$lib/utils/services/api';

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

type Translate = (key: string, values?: Record<string, string>) => string;

/** Builds the image dialog's copy from the dashboard translations. */
export function buildImageUploadModalLabels(translate: Translate): ImageUploadModalLabels {
  const key = 'media_manager.upload.image_modal';

  return {
    title: translate(`${key}.title`),
    tabs: {
      upload: translate('media_manager.upload.add_media.tabs.upload'),
      library: translate(`${key}.tabs.library`),
      unsplash: translate(`${key}.tabs.unsplash`),
      link: translate(`${key}.tabs.link`)
    },
    subtitles: {
      upload: translate(`${key}.subtitles.upload`),
      library: translate(`${key}.subtitles.library`),
      unsplash: translate(`${key}.subtitles.unsplash`),
      link: translate(`${key}.subtitles.link`)
    },
    dropLabel: translate(`${key}.drop`),
    accepted: translate(`${key}.accepted`),
    uploading: translate(`${key}.uploading`),
    uploadFailed: translate(`${key}.upload_failed`),
    unsupported: (type) => translate(`${key}.unsupported`, { type }),
    searchPlaceholder: translate(`${key}.search_placeholder`),
    searchLabel: translate(`${key}.search_label`),
    searchPrompt: translate(`${key}.search_prompt`),
    searchFailed: translate(`${key}.search_failed`),
    photoBy: translate(`${key}.photo_by`),
    linkPlaceholder: translate(`${key}.link_placeholder`),
    insert: translate(`${key}.insert`)
  };
}
