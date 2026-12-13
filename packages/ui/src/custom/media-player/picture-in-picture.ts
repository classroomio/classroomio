const HAVE_METADATA = 1;
const WEBKIT_PICTURE_IN_PICTURE = 'picture-in-picture';
const WEBKIT_INLINE = 'inline';

const PICTURE_IN_PICTURE_STATE_EVENTS = [
  'loadedmetadata',
  'loadeddata',
  'resize',
  'emptied',
  'enterpictureinpicture',
  'leavepictureinpicture',
  'webkitpresentationmodechanged'
] as const;

type WebkitPresentationMode = 'inline' | 'picture-in-picture' | 'fullscreen';

export interface PictureInPictureDocument {
  readonly pictureInPictureEnabled?: boolean;
  readonly pictureInPictureElement?: unknown;
  exitPictureInPicture?: () => Promise<void>;
}

export interface PictureInPictureVideo {
  readonly readyState: number;
  readonly videoWidth: number;
  readonly disablePictureInPicture?: boolean;
  readonly ownerDocument: PictureInPictureDocument;
  readonly webkitPresentationMode?: WebkitPresentationMode;
  requestPictureInPicture?: () => Promise<unknown>;
  webkitSupportsPresentationMode?: (mode: WebkitPresentationMode) => boolean;
  webkitSetPresentationMode?: (mode: WebkitPresentationMode) => void;
}

export type PictureInPictureEventTarget = PictureInPictureVideo &
  Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

/**
 * True while `video` is the element shown in Picture-in-Picture.
 */
export function isPictureInPictureActive(video: PictureInPictureVideo): boolean {
  if (video.ownerDocument.pictureInPictureElement === video) return true;

  return video.webkitPresentationMode === WEBKIT_PICTURE_IN_PICTURE;
}

/**
 * True when the browser would accept a Picture-in-Picture request for `video` right now.
 */
export function canEnterPictureInPicture(video: PictureInPictureVideo): boolean {
  if (video.disablePictureInPicture) return false;
  if (video.readyState < HAVE_METADATA || video.videoWidth === 0) return false;

  if (typeof video.webkitSupportsPresentationMode === 'function') {
    return video.webkitSupportsPresentationMode(WEBKIT_PICTURE_IN_PICTURE);
  }

  return Boolean(video.ownerDocument.pictureInPictureEnabled) && typeof video.requestPictureInPicture === 'function';
}

function enterPictureInPicture(video: PictureInPictureVideo): Promise<unknown> | void {
  if (typeof video.requestPictureInPicture === 'function') {
    return video.requestPictureInPicture();
  }

  video.webkitSetPresentationMode?.(WEBKIT_PICTURE_IN_PICTURE);
}

function exitPictureInPicture(video: PictureInPictureVideo): Promise<void> | void {
  const ownerDocument = video.ownerDocument;
  if (ownerDocument.pictureInPictureElement === video && typeof ownerDocument.exitPictureInPicture === 'function') {
    return ownerDocument.exitPictureInPicture();
  }

  video.webkitSetPresentationMode?.(WEBKIT_INLINE);
}

/**
 * Leaves Picture-in-Picture when `video` is in it, otherwise enters it when the browser allows.
 * Call it from the click that asked for it. Resolves `false` instead of rejecting when the browser refuses.
 */
export async function togglePictureInPicture(video: PictureInPictureVideo): Promise<boolean> {
  try {
    if (isPictureInPictureActive(video)) {
      await exitPictureInPicture(video);
      return true;
    }

    if (!canEnterPictureInPicture(video)) return false;

    await enterPictureInPicture(video);
    return true;
  } catch {
    return false;
  }
}

/**
 * Hides `buttons` unless `video` is in Picture-in-Picture or can enter it, and keeps them in sync
 * as the media loads or changes. Returns a function that stops syncing.
 */
export function syncPictureInPictureControls(
  video: PictureInPictureEventTarget,
  buttons: Array<Pick<HTMLElement, 'hidden'>>
): () => void {
  const update = () => {
    const available = isPictureInPictureActive(video) || canEnterPictureInPicture(video);
    for (const button of buttons) {
      button.hidden = !available;
    }
  };

  update();
  for (const type of PICTURE_IN_PICTURE_STATE_EVENTS) {
    video.addEventListener(type, update);
  }

  return () => {
    for (const type of PICTURE_IN_PICTURE_STATE_EVENTS) {
      video.removeEventListener(type, update);
    }
  };
}
