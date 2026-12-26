import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getLatestRef: vi.fn(),
  updateSettings: vi.fn()
}));

vi.mock('@cio/db/queries/lesson-video-ref', () => ({
  getLatestLessonVideoRef: mocks.getLatestRef,
  updateLessonVideoRefSettings: mocks.updateSettings
}));

import { AppError } from '@cio/utils/errors';
import { resolveLessonVideoSettings, saveLessonVideoSettings } from '@api/services/lesson-video/settings';

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const LESSON_ID = '22222222-2222-4222-8222-222222222222';

function ref(overrides: { theme?: string; voiceEnabled?: boolean } = {}) {
  return {
    id: 'ref-1',
    theme: overrides.theme ?? 'chalkboard',
    voiceEnabled: overrides.voiceEnabled ?? true
  };
}

describe('lesson video settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('names no look when the lesson has no video yet, so the video service picks it', async () => {
    mocks.getLatestRef.mockResolvedValue(null);

    expect(
      await resolveLessonVideoSettings({ organizationId: ORGANIZATION_ID, lessonId: LESSON_ID, language: 'en' })
    ).toEqual({ theme: undefined, voice: true });
  });

  it('reuses the look and voice saved on the pointer row', async () => {
    mocks.getLatestRef.mockResolvedValue(ref({ theme: 'tablet', voiceEnabled: false }));

    expect(
      await resolveLessonVideoSettings({ organizationId: ORGANIZATION_ID, lessonId: LESSON_ID, language: 'en' })
    ).toEqual({ theme: 'tablet', voice: false });
  });

  it('lets the request override what the row holds', async () => {
    mocks.getLatestRef.mockResolvedValue(ref({ theme: 'tablet', voiceEnabled: true }));

    expect(
      await resolveLessonVideoSettings({
        organizationId: ORGANIZATION_ID,
        lessonId: LESSON_ID,
        language: 'en',
        requested: { theme: 'sketch', voice: false }
      })
    ).toEqual({ theme: 'sketch', voice: false });
  });

  it('keeps a stored look it has never heard of, because the service owns the list', async () => {
    mocks.getLatestRef.mockResolvedValue(ref({ theme: 'neon.pink' }));

    expect(
      (await resolveLessonVideoSettings({ organizationId: ORGANIZATION_ID, lessonId: LESSON_ID, language: 'en' })).theme
    ).toBe('neon.pink');
  });

  it('saves the settings on the pointer row', async () => {
    mocks.updateSettings.mockResolvedValue(ref({ theme: 'sketch', voiceEnabled: false }));

    const saved = await saveLessonVideoSettings({
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      language: 'en',
      settings: { theme: 'sketch', voice: false }
    });

    expect(mocks.updateSettings).toHaveBeenCalledWith({
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      language: 'en',
      theme: 'sketch',
      voiceEnabled: false
    });
    expect(saved).toEqual({ theme: 'sketch', voice: false });
  });

  it('answers 404 when there is no video row to save the settings on', async () => {
    mocks.updateSettings.mockResolvedValue(null);

    await expect(
      saveLessonVideoSettings({
        organizationId: ORGANIZATION_ID,
        lessonId: LESSON_ID,
        language: 'en',
        settings: { voice: false }
      })
    ).rejects.toBeInstanceOf(AppError);
  });
});
