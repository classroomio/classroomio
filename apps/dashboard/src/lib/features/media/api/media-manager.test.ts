import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$features/ui/utils/limit-reached-utils', () => ({ showLimitReachedPromptForError: vi.fn() }));
vi.mock('$features/course/api/presign.svelte', () => ({ presignApi: {} }));
vi.mock('$features/course/api/package.svelte', () => ({ packageApi: {} }));
vi.mock('$features/ui/sidebar/org-sidebar/org-nav-counts.svelte', () => ({ orgNavCountsApi: {} }));
vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { error: vi.fn(), success: vi.fn() } }));
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));
vi.mock('$lib/utils/services/api', () => ({
  BaseApiWithErrors: class {},
  classroomio: {},
  hasErrorCode: () => false,
  matchesError: () => false
}));

import { MediaApi } from './media-manager.svelte';
import type { OrganizationAsset } from '../utils/types';

const entry = (id: string, title: string, isBeingMade: boolean) =>
  ({ id, title, videoMaker: { status: 'draft', language: 'en', isBeingMade } }) as OrganizationAsset;

describe('refreshVideoMakerStates', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('takes over which videos are being made, and leaves the rest of the list alone', async () => {
    const media = new MediaApi();
    media.assets = [entry('a', 'Tides', false), entry('further-down', 'Moon', false)];
    vi.spyOn(MediaApi.prototype, 'listAssets').mockImplementation(async function (this: MediaApi) {
      this.assets = [entry('a', 'Renamed', true), entry('added', 'New', false)];

      return true;
    });

    await media.refreshVideoMakerStates({ page: 1 });

    expect(media.assets).toEqual([entry('a', 'Tides', true), entry('further-down', 'Moon', false)]);
  });

  it('keeps the list when it cannot be read', async () => {
    const media = new MediaApi();
    media.assets = [entry('a', 'Tides', true)];
    vi.spyOn(MediaApi.prototype, 'listAssets').mockResolvedValue(false);

    await media.refreshVideoMakerStates({ page: 1 });

    expect(media.assets).toEqual([entry('a', 'Tides', true)]);
  });
});
