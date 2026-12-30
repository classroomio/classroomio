// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte/svelte5';
import { describe, expect, it, vi } from 'vitest';
import FreePictures from './free-pictures.svelte';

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

const cloud = { id: 'one', title: 'Cloud', credit: 'Ada · CC0', thumbnailUrl: 'https://media.example.com/one.webp' };

function show(
  searchPictures = vi.fn(async () => ({ pictures: [cloud], failure: '' as const })),
  onPickFound = vi.fn(async () => '')
) {
  const onDone = vi.fn();
  const picture = { name: 'Rain cloud', words: 'rain cloud', scene: 2 };
  render(FreePictures, { props: { request: { picture, searchPictures, onPickFound }, onDone } });

  return { searchPictures, onPickFound, onDone };
}

describe('free pictures', () => {
  it('opens with pictures of what is shown now, each with its credit, and closes once one is used', async () => {
    const { searchPictures, onPickFound, onDone } = show();
    await fireEvent.click(await screen.findByTitle('Cloud'));

    expect(searchPictures).toHaveBeenCalledWith('rain cloud');
    expect(screen.getByText('Ada · CC0')).toBeTruthy();
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(onPickFound).toHaveBeenCalledWith('one');
  });

  it('stays open and says why a picture was refused', async () => {
    const { onDone } = show(
      undefined,
      vi.fn(async () => 'This picture is too small')
    );
    await fireEvent.click(await screen.findByTitle('Cloud'));

    expect((await screen.findByRole('alert')).textContent).toBe('This picture is too small');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('offers another try when the search is busy', async () => {
    const search = vi.fn();
    search.mockResolvedValueOnce({ pictures: [], failure: 'busy' });
    search.mockResolvedValueOnce({ pictures: [cloud], failure: '' });
    show(search);
    await screen.findByText('lesson_video.free_pictures.failure.busy');
    await fireEvent.click(screen.getByText('lesson_video.action.retry'));

    expect(await screen.findByTitle('Cloud')).toBeTruthy();
  });

  it('ends the wait when the search or the replacement breaks off', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const search = vi.fn();
    search.mockRejectedValueOnce(new Error('gone'));
    search.mockResolvedValueOnce({ pictures: [cloud], failure: '' });
    const { onDone } = show(search, vi.fn().mockRejectedValue(new Error('gone')));
    await screen.findByText('lesson_video.free_pictures.failure.offline');
    await fireEvent.click(screen.getByText('lesson_video.action.retry'));
    await fireEvent.click(await screen.findByTitle('Cloud'));

    expect((await screen.findByRole('alert')).textContent).toBe('lesson_video.state.unavailable');
    expect((screen.getByTitle('Cloud') as HTMLButtonElement).disabled).toBe(false);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('says so when nothing was found', async () => {
    show(vi.fn(async () => ({ pictures: [], failure: '' as const })));

    expect(await screen.findByText('lesson_video.free_pictures.none')).toBeTruthy();
  });
});
