import { t } from '$lib/utils/functions/translations';

const KEY = 'course.navItem.lessons.materials.blocks.item_media';

export interface ItemMediaLabels {
  addImage: string;
  addVideo: string;
  removeImage: string;
  removeVideo: string;
}

export function getItemMediaLabels(): ItemMediaLabels {
  return {
    addImage: t.get(`${KEY}.add_image`),
    addVideo: t.get(`${KEY}.add_video`),
    removeImage: t.get(`${KEY}.remove_image`),
    removeVideo: t.get(`${KEY}.remove_video`)
  };
}
