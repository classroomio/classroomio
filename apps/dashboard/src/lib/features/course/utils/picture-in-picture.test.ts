import { describe, expect, it, vi } from 'vitest';
import {
  canEnterPictureInPicture,
  isPictureInPictureActive,
  syncPictureInPictureControls,
  togglePictureInPicture,
  type PictureInPictureDocument
} from '@cio/ui/custom/media-player/picture-in-picture';

const HAVE_NOTHING = 0;
const HAVE_METADATA = 1;

interface FakeVideoInit {
  readyState?: number;
  videoWidth?: number;
  disablePictureInPicture?: boolean;
  pictureInPictureEnabled?: boolean;
  requestPictureInPicture?: () => Promise<unknown>;
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void;
  webkitPresentationMode?: 'inline' | 'picture-in-picture' | 'fullscreen';
}

class FakeDocument implements PictureInPictureDocument {
  pictureInPictureElement: unknown = null;
  exitPictureInPicture = vi.fn(async () => {
    this.pictureInPictureElement = null;
  });

  constructor(public pictureInPictureEnabled: boolean) {}
}

class FakeVideo extends EventTarget {
  readyState: number;
  videoWidth: number;
  disablePictureInPicture: boolean;
  ownerDocument: FakeDocument;
  webkitPresentationMode?: 'inline' | 'picture-in-picture' | 'fullscreen';
  requestPictureInPicture?: () => Promise<unknown>;
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void;

  constructor(init: FakeVideoInit = {}) {
    super();
    this.readyState = init.readyState ?? HAVE_METADATA;
    this.videoWidth = init.videoWidth ?? 640;
    this.disablePictureInPicture = init.disablePictureInPicture ?? false;
    this.ownerDocument = new FakeDocument(init.pictureInPictureEnabled ?? true);
    this.webkitPresentationMode = init.webkitPresentationMode;
    this.webkitSupportsPresentationMode = init.webkitSupportsPresentationMode;
    this.webkitSetPresentationMode = init.webkitSetPresentationMode;
    this.requestPictureInPicture =
      'requestPictureInPicture' in init
        ? init.requestPictureInPicture
        : vi.fn(async () => {
            this.ownerDocument.pictureInPictureElement = this;
          });
  }
}

function rejectWith(name: string, message: string) {
  return vi.fn(() => Promise.reject(Object.assign(new Error(message), { name })));
}

describe('canEnterPictureInPicture', () => {
  it('is false before metadata has loaded', () => {
    expect(canEnterPictureInPicture(new FakeVideo({ readyState: HAVE_NOTHING, videoWidth: 0 }))).toBe(false);
  });

  it('is false when the media has no video track', () => {
    expect(canEnterPictureInPicture(new FakeVideo({ videoWidth: 0 }))).toBe(false);
  });

  it('is false when the element disables Picture-in-Picture', () => {
    expect(canEnterPictureInPicture(new FakeVideo({ disablePictureInPicture: true }))).toBe(false);
  });

  it('is false when the page has no Picture-in-Picture support', () => {
    expect(canEnterPictureInPicture(new FakeVideo({ pictureInPictureEnabled: false }))).toBe(false);
  });

  it('is false when the element has no request method', () => {
    expect(canEnterPictureInPicture(new FakeVideo({ requestPictureInPicture: undefined }))).toBe(false);
  });

  it('is true once a video with a track has metadata', () => {
    expect(canEnterPictureInPicture(new FakeVideo())).toBe(true);
  });

  it('follows WebKit element support over page support', () => {
    const unsupported = new FakeVideo({ webkitSupportsPresentationMode: () => false });
    const supported = new FakeVideo({
      pictureInPictureEnabled: false,
      webkitSupportsPresentationMode: (mode) => mode === 'picture-in-picture'
    });

    expect(canEnterPictureInPicture(unsupported)).toBe(false);
    expect(canEnterPictureInPicture(supported)).toBe(true);
  });
});

describe('isPictureInPictureActive', () => {
  it('reads the standard and WebKit state', () => {
    const standard = new FakeVideo();
    standard.ownerDocument.pictureInPictureElement = standard;
    const webkit = new FakeVideo({ webkitPresentationMode: 'picture-in-picture' });

    expect(isPictureInPictureActive(standard)).toBe(true);
    expect(isPictureInPictureActive(webkit)).toBe(true);
    expect(isPictureInPictureActive(new FakeVideo({ webkitPresentationMode: 'inline' }))).toBe(false);
  });
});

describe('togglePictureInPicture', () => {
  it('does not call the browser before metadata has loaded', async () => {
    const video = new FakeVideo({ readyState: HAVE_NOTHING, videoWidth: 0 });

    await expect(togglePictureInPicture(video)).resolves.toBe(false);
    expect(video.requestPictureInPicture).not.toHaveBeenCalled();
  });

  it.each([
    ['InvalidStateError', 'Metadata for the video element are not loaded yet.'],
    ['InvalidStateError', 'The video element is not ready to enter the Picture-in-Picture mode.'],
    ['NotSupportedError', 'The video element does not support the Picture-in-Picture mode.'],
    ['NotAllowedError', 'Must be handling a user gesture to request picture in picture.']
  ])('resolves false instead of rejecting on %s', async (name, message) => {
    const video = new FakeVideo({ requestPictureInPicture: rejectWith(name, message) });

    await expect(togglePictureInPicture(video)).resolves.toBe(false);
    expect(video.requestPictureInPicture).toHaveBeenCalledTimes(1);
  });

  it('requests Picture-in-Picture synchronously so the click still counts as a user gesture', () => {
    const video = new FakeVideo();

    void togglePictureInPicture(video);

    expect(video.requestPictureInPicture).toHaveBeenCalledTimes(1);
  });

  it('prefers the standard API and never also calls the WebKit one', async () => {
    const webkitSetPresentationMode = vi.fn();
    const video = new FakeVideo({ webkitSupportsPresentationMode: () => true, webkitSetPresentationMode });

    await expect(togglePictureInPicture(video)).resolves.toBe(true);
    expect(video.requestPictureInPicture).toHaveBeenCalledTimes(1);
    expect(webkitSetPresentationMode).not.toHaveBeenCalled();
  });

  it('falls back to the WebKit API when the standard one is missing', async () => {
    const webkitSetPresentationMode = vi.fn();
    const video = new FakeVideo({
      requestPictureInPicture: undefined,
      webkitSupportsPresentationMode: () => true,
      webkitSetPresentationMode
    });

    await expect(togglePictureInPicture(video)).resolves.toBe(true);
    expect(webkitSetPresentationMode).toHaveBeenCalledWith('picture-in-picture');
  });

  it('exits when the video is already in Picture-in-Picture', async () => {
    const video = new FakeVideo();
    video.ownerDocument.pictureInPictureElement = video;

    await expect(togglePictureInPicture(video)).resolves.toBe(true);
    expect(video.ownerDocument.exitPictureInPicture).toHaveBeenCalledTimes(1);
    expect(video.requestPictureInPicture).not.toHaveBeenCalled();
  });

  it('exits WebKit presentation mode when only WebKit reports it', async () => {
    const webkitSetPresentationMode = vi.fn();
    const video = new FakeVideo({ webkitPresentationMode: 'picture-in-picture', webkitSetPresentationMode });

    await expect(togglePictureInPicture(video)).resolves.toBe(true);
    expect(webkitSetPresentationMode).toHaveBeenCalledWith('inline');
  });

  it('resolves false when exiting is rejected', async () => {
    const video = new FakeVideo();
    video.ownerDocument.pictureInPictureElement = video;
    video.ownerDocument.exitPictureInPicture.mockRejectedValueOnce(new Error('exit failed'));

    await expect(togglePictureInPicture(video)).resolves.toBe(false);
  });
});

describe('syncPictureInPictureControls', () => {
  it('hides the buttons until metadata loads and again when the source is emptied', () => {
    const video = new FakeVideo({ readyState: HAVE_NOTHING, videoWidth: 0 });
    const button = { hidden: false };

    syncPictureInPictureControls(video, [button]);
    expect(button.hidden).toBe(true);

    video.readyState = HAVE_METADATA;
    video.videoWidth = 640;
    video.dispatchEvent(new Event('loadedmetadata'));
    expect(button.hidden).toBe(false);

    video.readyState = HAVE_NOTHING;
    video.videoWidth = 0;
    video.dispatchEvent(new Event('emptied'));
    expect(button.hidden).toBe(true);
  });

  it('keeps the buttons hidden where the element cannot use Picture-in-Picture', () => {
    const video = new FakeVideo({ webkitSupportsPresentationMode: () => false });
    const button = { hidden: false };

    syncPictureInPictureControls(video, [button]);
    video.dispatchEvent(new Event('loadedmetadata'));

    expect(button.hidden).toBe(true);
  });

  it('keeps the buttons visible while the video is in Picture-in-Picture', () => {
    const video = new FakeVideo({ webkitSupportsPresentationMode: () => false });
    const button = { hidden: true };

    syncPictureInPictureControls(video, [button]);
    video.webkitPresentationMode = 'picture-in-picture';
    video.dispatchEvent(new Event('webkitpresentationmodechanged'));

    expect(button.hidden).toBe(false);
  });

  it('stops updating after cleanup', () => {
    const video = new FakeVideo({ readyState: HAVE_NOTHING, videoWidth: 0 });
    const button = { hidden: false };

    const stop = syncPictureInPictureControls(video, [button]);
    stop();
    video.readyState = HAVE_METADATA;
    video.videoWidth = 640;
    video.dispatchEvent(new Event('loadedmetadata'));

    expect(button.hidden).toBe(true);
  });
});
