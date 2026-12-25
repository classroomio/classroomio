import { t } from '$lib/utils/functions/translations';

const PROCESSING_BASE = 'course.navItem.lessons.materials.tabs.video.add_video.processing';

export function processingLabel(stage: string | null, status: string): string {
  if (status === 'failed') return t.get(`${PROCESSING_BASE}.failed`);
  if (status === 'canceled') return t.get(`${PROCESSING_BASE}.canceled`);
  if (status === 'completed') return t.get(`${PROCESSING_BASE}.completed`);

  switch (stage) {
    case 'probing':
      return t.get(`${PROCESSING_BASE}.probing`);
    case 'thumbnailing':
      return t.get(`${PROCESSING_BASE}.thumbnailing`);
    case 'extracting-audio':
      return t.get(`${PROCESSING_BASE}.extracting_audio`);
    case 'transcribing':
      return t.get(`${PROCESSING_BASE}.transcribing`);
    case 'compressing':
      return t.get(`${PROCESSING_BASE}.compressing`);
    default:
      return t.get(`${PROCESSING_BASE}.queued`);
  }
}
