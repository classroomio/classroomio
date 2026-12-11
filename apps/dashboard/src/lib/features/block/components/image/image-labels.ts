import type { ImageLightboxLabels } from '@cio/ui/custom/image-lightbox';
import { t } from '$lib/utils/functions/translations';

const KEY = 'course.navItem.lessons.materials.blocks.image';

export interface ImageViewLabels {
  enlargeLabel: string;
  lightboxLabels: ImageLightboxLabels;
}

/**
 * Reads the labels through `translate`; pass `$t` from a component so they follow the active locale.
 */
export function getImageViewLabels(translate: typeof t.get = t.get): ImageViewLabels {
  return {
    enlargeLabel: translate(`${KEY}.enlarge`),
    lightboxLabels: {
      close: translate(`${KEY}.lightbox.close`),
      zoomIn: translate(`${KEY}.lightbox.zoom_in`),
      zoomOut: translate(`${KEY}.lightbox.zoom_out`),
      previous: translate(`${KEY}.lightbox.previous`),
      next: translate(`${KEY}.lightbox.next`)
    }
  };
}
