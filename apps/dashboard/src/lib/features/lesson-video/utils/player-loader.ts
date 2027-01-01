import { LESSON_VIDEO_ELEMENT_TAG, LESSON_VIDEO_STUDIO_ELEMENT_TAG } from '../utils/types';

const loadedPlayers = new Map<string, Promise<void>>();

/**
 * Loads the service's player bundle once per page and resolves when the custom element is
 * defined. The bundle is versioned (`/player/v1/player.js`) and served by the service origin,
 * so the dashboard only ever holds a loader.
 */
export function loadLessonVideoPlayer(playerOrigin: string): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();

  const src = `${playerOrigin.replace(/\/+$/, '')}/player/v1/player.js`;
  const existing = loadedPlayers.get(src);
  if (existing) return existing;

  const pending = new Promise<void>((resolve, reject) => {
    if (window.customElements.get(LESSON_VIDEO_ELEMENT_TAG)) {
      resolve();
      return;
    }

    const script = document.createElement('script');
    // The service ships an ES module bundle; a classic script never defines the element.
    script.type = 'module';
    script.src = src;
    script.async = true;
    const fail = () => {
      loadedPlayers.delete(src);
      reject(new Error('Failed to load the lesson video player'));
    };
    script.onload = () => (window.customElements.get(LESSON_VIDEO_ELEMENT_TAG) ? resolve() : fail());
    script.onerror = fail;

    document.head.append(script);
  });

  loadedPlayers.set(src, pending);

  return pending;
}

function studioTakes(attribute: string): boolean {
  const studio = window.customElements.get(LESSON_VIDEO_STUDIO_ELEMENT_TAG) as
    | { observedAttributes?: string[] }
    | undefined;

  return studio?.observedAttributes?.includes(attribute) ?? false;
}

/** Whether the loaded studio shows Studio voice and Regenerate itself. One from an older service leaves them to its host. */
export function studioShowsHostSettings(): boolean {
  return studioTakes('host-settings');
}

/** Whether the loaded studio shows by itself that a first video is being made, or why it cannot be. */
export function studioShowsMaking(): boolean {
  return studioTakes('making');
}
