import type { ProcessBlockLabels } from '@cio/ui/custom/block';
import { t } from '$lib/utils/functions/translations';
import type { ProcessStepCopy } from './process-utils';

const KEY = 'course.navItem.lessons.materials.blocks.process';

/**
 * Reads the labels through `translate`; pass `$t` from a component so they follow the active locale.
 */
export function getProcessLabels(translate: typeof t.get = t.get): ProcessBlockLabels {
  return {
    stepper: translate(`${KEY}.stepper`),
    goToStep: (step) => translate(`${KEY}.go_to_step`, { step }),
    untitledStep: translate(`${KEY}.untitled_step`),
    headingPlaceholder: translate(`${KEY}.heading_placeholder`),
    bodyPlaceholder: translate(`${KEY}.body_placeholder`),
    addMedia: translate(`${KEY}.add_media`),
    imageOption: translate(`${KEY}.image_option`),
    removeImage: translate(`${KEY}.remove_image`),
    deleteStep: translate(`${KEY}.delete_step`),
    addStep: translate(`${KEY}.add_step`),
    back: translate(`${KEY}.back`),
    next: translate(`${KEY}.next`),
    startOver: translate(`${KEY}.start_over`),
    progress: translate(`${KEY}.progress`),
    stepCount: (current, total) => translate(`${KEY}.step_count`, { current, total })
  };
}

export function getNewStepCopy(): ProcessStepCopy {
  return { heading: t.get(`${KEY}.new_step_heading`), body: t.get(`${KEY}.new_step_body`) };
}

export function getProcessExampleCopy(): ProcessStepCopy[] {
  return [1, 2, 3].map((number) => ({
    heading: t.get(`${KEY}.example.heading_${number}`),
    body: t.get(`${KEY}.example.body_${number}`)
  }));
}
