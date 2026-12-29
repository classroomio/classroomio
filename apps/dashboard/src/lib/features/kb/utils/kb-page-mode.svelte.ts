import type { KbPageMode } from './types';

/** The open page's reading or editing mode, shared with the kb shortcuts and palette. */
class KbPageModeBridge {
  canEdit = $state(false);
  mode = $state<KbPageMode>('view');

  reset() {
    this.canEdit = false;
    this.mode = 'view';
  }
}

export const kbPageModeBridge = new KbPageModeBridge();
