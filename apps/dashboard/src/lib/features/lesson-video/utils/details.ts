import { loadLessonVideoPlayer } from './player-loader';
import { LESSON_VIDEO_ELEMENT_TAG, type LessonVideoDetails } from './types';

const PLAYER_READY_TIMEOUT_MS = 15_000;

/** The title and still of the video a playback token opens, or null when it cannot be read. */
export async function readLessonVideoDetails(playerOrigin: string, token: string): Promise<LessonVideoDetails | null> {
  try {
    const response = await fetch(`${playerOrigin.replace(/\/+$/, '')}/v1/play/${encodeURIComponent(token)}`);
    if (!response.ok) return null;

    const { title, posterUrl } = await response.json();

    return {
      title: typeof title === 'string' ? title : undefined,
      posterUrl: typeof posterUrl === 'string' ? posterUrl : undefined
    };
  } catch {
    return null;
  }
}

/**
 * The length the player itself shows for a video, or null when it cannot be read. Only the player
 * knows it, so a player that never plays is loaded out of sight and removed once it has answered.
 */
export async function readLessonVideoDuration(playerOrigin: string, token: string): Promise<number | null> {
  try {
    await loadLessonVideoPlayer(playerOrigin);
  } catch {
    return null;
  }

  const host = document.createElement('div');
  const player = document.createElement(LESSON_VIDEO_ELEMENT_TAG);
  host.hidden = true;
  player.setAttribute('board-only', '');
  player.setAttribute('token', token);
  host.append(player);

  return new Promise((resolve) => {
    const finish = (durationMs: number | null) => {
      clearTimeout(timer);
      host.remove();
      resolve(durationMs);
    };
    const timer = setTimeout(() => finish(null), PLAYER_READY_TIMEOUT_MS);

    player.addEventListener('phasechange', (event) => {
      const { phase, durationMs } = (event as CustomEvent<{ phase?: string; durationMs?: number }>).detail;

      if (phase === 'paused') finish(durationMs || null);
    });

    document.body.append(host);
  });
}
