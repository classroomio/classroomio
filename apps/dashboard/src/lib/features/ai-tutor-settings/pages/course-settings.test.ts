// @vitest-environment jsdom
import { render, screen } from '@testing-library/svelte/svelte5';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const digDeeper = vi.hoisted(() => ({ isEnabled: false, show: vi.fn() }));

vi.mock('@cio/utils/constants/lesson-video', () => ({
  get IS_DIG_DEEPER_ENABLED() {
    return digDeeper.isEnabled;
  }
}));

/** Vitest resolves svelte to its server build, where onMount does nothing. */
vi.mock('svelte', async (importOriginal) => ({
  ...(await importOriginal<typeof import('svelte')>()),
  onMount: (run: () => void) => queueMicrotask(run)
}));

vi.mock('$lib/utils/constants/ai', () => ({ IS_AI_ENABLED: true }));

vi.mock('$features/lesson-video', () => ({ CourseDigDeeper: digDeeper.show }));

vi.mock('$features/ui', () => ({
  AttentionHighlight: (anchor: Comment, { children }: { children: (anchor: Comment) => void }) => children(anchor),
  UnsavedChanges: () => ({})
}));

vi.mock('@cio/ui/base/switch', () => ({ Switch: () => ({}) }));

vi.mock('../components/tutor-settings-form.svelte', () => ({ default: () => ({}) }));

vi.mock('../api/ai-tutor.svelte', () => ({
  aiTutorApi: { saving: false, courseSettings: null, fetchCourseSettings: vi.fn(async () => undefined) }
}));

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

import CourseSettings from './course-settings.svelte';

describe('Dig deeper in the AI Tutor settings of a course', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    digDeeper.show.mockClear();
  });

  it.each([
    { state: 'off', times: 0 },
    { state: 'on', times: 1 }
  ])('shows its section $times times while the switch is $state', async ({ state, times }) => {
    digDeeper.isEnabled = state === 'on';
    render(CourseSettings, { props: { courseId: 'course-1' } });
    await screen.findByText('aiTutor.section.inheritance');

    expect(digDeeper.show).toHaveBeenCalledTimes(times);
  });
});
