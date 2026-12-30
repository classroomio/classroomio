// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte/svelte5';
import type { Writable } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({
  page: { url: new URL('https://app.test/org/acme') },
  hasVideoMaker: vi.fn(() => true),
  goToVideoForm: vi.fn(),
  clearFeatureRequest: vi.fn()
}));

/** Without this the coach mark gets Svelte's server build, where a component is never mounted. */
vi.mock('svelte', () => vi.importActual('../../../../../node_modules/svelte/src/index-client.js'));
vi.mock('$app/state', () => ({ page: app.page }));
vi.mock('../utils/video-maker', () => ({
  hasVideoMaker: app.hasVideoMaker,
  goToVideoForm: app.goToVideoForm,
  clearFeatureRequest: app.clearFeatureRequest
}));
vi.mock('$lib/utils/store/org', async () => {
  const { writable } = await import('svelte/store');

  return { currentOrgPath: writable('/org/acme'), isOrgTeamMember: writable<boolean | null>(true) };
});
vi.mock('$lib/utils/store/user', async () => {
  const { writable } = await import('svelte/store');

  return { profile: writable({ id: 'ada', isEmailVerified: true }) };
});
vi.mock('$lib/utils/functions/translations', () => {
  const translate = (key: string) => key;

  return {
    t: Object.assign(translate, {
      get: translate,
      subscribe: (run: (value: typeof translate) => void) => {
        run(translate);

        return () => {};
      }
    })
  };
});

import { isOrgTeamMember } from '$lib/utils/store/org';
import { profile } from '$lib/utils/store/user';
import { rememberRequestedFeature } from '../utils/requested-feature';
import VideoMakerNav from './video-maker-nav.svelte';

const teamMember = isOrgTeamMember as unknown as Writable<boolean | null>;
const person = profile as unknown as Writable<{ id: string; isEmailVerified: boolean }>;
const button = () => screen.queryByTestId('nav-video-maker');
const coachMark = () => screen.queryByTestId('video-maker-coach-mark');
const dismiss = () => fireEvent.click(screen.getByTestId('video-maker-coach-mark-dismiss'));

function openDashboard() {
  cleanup();
  render(VideoMakerNav);
}

describe('Video Maker in the top navigation', () => {
  beforeEach(() => {
    teamMember.set(true);
    person.set({ id: 'ada', isEmailVerified: true });
    app.page.url = new URL('https://app.test/org/acme');
    app.hasVideoMaker.mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    app.goToVideoForm.mockReset();
    app.clearFeatureRequest.mockReset();
  });

  it.each([false, null])('is not there for someone who may not create (%s)', (isTeamMember) => {
    teamMember.set(isTeamMember);
    openDashboard();

    expect(button()).toBeNull();
    expect(coachMark()).toBeNull();
  });

  it('is not there where Video Maker is not configured', () => {
    app.hasVideoMaker.mockReturnValue(false);
    openDashboard();

    expect(button()).toBeNull();
    expect(coachMark()).toBeNull();
  });

  it('says New once, as part of the name of the button', () => {
    openDashboard();

    expect(screen.getAllByText('video_guide.new_badge')).toHaveLength(1);
    expect(button()?.textContent?.replace(/\s+/g, ' ').trim()).toBe('lesson_video.button.label video_guide.new_badge');
  });

  it('opens its form on the Media page, and closes the coach mark for good', async () => {
    openDashboard();
    expect(coachMark()).not.toBeNull();

    await fireEvent.click(button()!);
    expect(app.goToVideoForm).toHaveBeenCalledWith('/org/acme');
    expect(coachMark()).toBeNull();

    openDashboard();
    expect(coachMark()).toBeNull();
  });

  it('shows the coach mark once to each person', async () => {
    openDashboard();
    await dismiss();
    openDashboard();
    expect(coachMark()).toBeNull();

    person.set({ id: 'grace', isEmailVerified: true });
    openDashboard();
    expect(coachMark()).not.toBeNull();
  });

  it('shows it once more to a person who came for Video Maker', async () => {
    openDashboard();
    await dismiss();
    expect(app.clearFeatureRequest).not.toHaveBeenCalled();

    rememberRequestedFeature(new URLSearchParams('?feature=video-maker'));
    openDashboard();
    expect(coachMark()).not.toBeNull();
    expect(app.clearFeatureRequest).toHaveBeenCalledWith(app.page.url);

    await dismiss();
    openDashboard();
    expect(coachMark()).toBeNull();
  });

  it('waits for a verified email and for the welcome window', () => {
    rememberRequestedFeature(new URLSearchParams('?feature=video-maker'));
    person.set({ id: 'ada', isEmailVerified: false });
    openDashboard();
    expect(button()).not.toBeNull();
    expect(coachMark()).toBeNull();

    person.set({ id: 'ada', isEmailVerified: true });
    app.page.url = new URL('https://app.test/org/acme?welcomePopup=true');
    openDashboard();
    expect(coachMark()).toBeNull();

    app.page.url = new URL('https://app.test/org/acme');
    openDashboard();
    expect(coachMark()).not.toBeNull();
  });
});
