import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/organization', () => ({ getOrganizationMemberRoleId: vi.fn() }));
vi.mock('@cio/db/queries/learning-path', () => ({ getMemberByPathAndProfile: vi.fn() }));
vi.mock('@api/services/learning-path/learning-path', () => ({
  assertCanManageLearningPath: vi.fn(),
  createLearningPathService: vi.fn(),
  deleteLearningPathService: vi.fn(),
  getLearningPathDetail: vi.fn(),
  listOrgLearningPaths: vi.fn(),
  resolveLearningPath: vi.fn(),
  updateLearningPathService: vi.fn(),
  updateLearningPathSettingsService: vi.fn()
}));
vi.mock('@api/services/assets/hero-video', () => ({ buildHeroVideoFromInput: vi.fn() }));

import { ROLE } from '@cio/utils/constants';
import { getOrganizationMemberRoleId } from '@cio/db/queries/organization';
import { resolveLearningPath, updateLearningPathSettingsService } from '@api/services/learning-path/learning-path';
import { buildHeroVideoFromInput } from '@api/services/assets/hero-video';
import { updatePublicApiLearningPathService } from '@api/services/v1/learning-paths/learning-path';

const ORG_ID = 'org-1';
const ACTOR_ID = 'actor-1';
const PATH_ID = '22222222-2222-4222-8222-222222222222';
const CURRENT_VIDEO = { type: 'youtube' as const, link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' };
const NEW_VIDEO = { type: 'vimeo' as const, link: 'https://vimeo.com/76979871' };

const sentUpdate = () => vi.mocked(updateLearningPathSettingsService).mock.calls[0]![2];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.ADMIN);
  vi.mocked(resolveLearningPath).mockResolvedValue({
    id: PATH_ID,
    organizationId: ORG_ID,
    landingPage: { title: 'Old', heroVideo: CURRENT_VIDEO }
  } as never);
  vi.mocked(updateLearningPathSettingsService).mockResolvedValue({ id: PATH_ID } as never);
});

describe('updatePublicApiLearningPathService hero video', () => {
  it('stores the video built from heroVideo and keeps the rest of the landing page', async () => {
    vi.mocked(buildHeroVideoFromInput).mockResolvedValue(NEW_VIDEO);

    await updatePublicApiLearningPathService(
      ORG_ID,
      ACTOR_ID,
      { pathId: PATH_ID },
      {
        heroVideo: { url: NEW_VIDEO.link }
      }
    );

    expect(buildHeroVideoFromInput).toHaveBeenCalledWith({ url: NEW_VIDEO.link }, ORG_ID);
    expect(sentUpdate()).toEqual({ landingPage: { title: 'Old', heroVideo: NEW_VIDEO } });
  });

  it('removes the video with null', async () => {
    vi.mocked(buildHeroVideoFromInput).mockResolvedValue(null);

    await updatePublicApiLearningPathService(ORG_ID, ACTOR_ID, { pathId: PATH_ID }, { heroVideo: null });

    expect(sentUpdate()).toEqual({ landingPage: { title: 'Old', heroVideo: null } });
  });

  it('keeps the current hero video when landingPage leaves it out', async () => {
    await updatePublicApiLearningPathService(
      ORG_ID,
      ACTOR_ID,
      { pathId: PATH_ID },
      {
        landingPage: { title: 'New' }
      }
    );

    expect(buildHeroVideoFromInput).not.toHaveBeenCalled();
    expect(sentUpdate()).toEqual({ landingPage: { title: 'New', heroVideo: CURRENT_VIDEO } });
  });

  it('leaves an update without landing page fields alone', async () => {
    await updatePublicApiLearningPathService(ORG_ID, ACTOR_ID, { pathId: PATH_ID }, { name: 'Renamed' });

    expect(sentUpdate()).toEqual({ name: 'Renamed' });
  });

  it('does not build a video for a path of another organization', async () => {
    vi.mocked(resolveLearningPath).mockResolvedValue({ id: PATH_ID, organizationId: 'org-2' } as never);

    await expect(
      updatePublicApiLearningPathService(ORG_ID, ACTOR_ID, { pathId: PATH_ID }, { heroVideo: { url: NEW_VIDEO.link } })
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(buildHeroVideoFromInput).not.toHaveBeenCalled();
  });
});
