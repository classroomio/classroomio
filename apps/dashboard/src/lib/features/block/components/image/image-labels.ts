import type { ImageLightboxLabels } from '@cio/ui/custom/image-lightbox';
import { t } from '$lib/utils/functions/translations';

const KEY = 'course.navItem.lessons.materials.blocks.image';

export interface ImageViewLabels {
  enlargeLabel: string;
  lightboxLabels: ImageLightboxLabels;
}

export function getImageViewLabels(): ImageViewLabels {
  return {
    enlargeLabel: t.get(`${KEY}.enlarge`),
    lightboxLabels: {
      close: t.get(`${KEY}.lightbox.close`),
      zoomIn: t.get(`${KEY}.lightbox.zoom_in`),
      zoomOut: t.get(`${KEY}.lightbox.zoom_out`),
      previous: t.get(`${KEY}.lightbox.previous`),
      next: t.get(`${KEY}.lightbox.next`)
    }
  };
}
