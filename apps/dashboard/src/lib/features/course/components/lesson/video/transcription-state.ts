import { transcriptionMinutesForDuration } from '@cio/utils/plans';

export type TranscriptionMenuState =
  | { kind: 'hidden' }
  | { kind: 'loading' }
  | { kind: 'off' }
  | { kind: 'ready'; neededMinutes: number | null; minutesLeft: number | null }
  | { kind: 'exhausted'; neededMinutes: number; minutesLeft: number }
  | { kind: 'transcribing' }
  | { kind: 'transcribed'; neededMinutes: number | null; minutesLeft: number | null };

export type TranscriptionStateInput = {
  canTranscribe: boolean;
  /** Linked videos fetch the platform's captions, which cost no minutes and work while transcription is off. */
  isLinkedVideo: boolean;
  isTranscribing: boolean;
  hasTranscript: boolean;
  durationSeconds: number | null;
  summary: { enabled: boolean; availableMinutes: number | null } | null;
};

/** Decides what the video menu offers for transcription: turn it on, buy minutes, transcribe or re-transcribe. */
export function getTranscriptionMenuState(input: TranscriptionStateInput): TranscriptionMenuState {
  if (!input.canTranscribe) return { kind: 'hidden' };
  if (input.isTranscribing) return { kind: 'transcribing' };

  if (input.isLinkedVideo) {
    return input.hasTranscript
      ? { kind: 'transcribed', neededMinutes: null, minutesLeft: null }
      : { kind: 'ready', neededMinutes: null, minutesLeft: null };
  }

  if (!input.summary) return { kind: 'loading' };
  if (!input.summary.enabled) return { kind: 'off' };

  const neededMinutes = input.durationSeconds ? transcriptionMinutesForDuration(input.durationSeconds) : null;
  const minutesLeft = input.summary.availableMinutes;

  if (minutesLeft !== null && minutesLeft < (neededMinutes ?? 1)) {
    return { kind: 'exhausted', neededMinutes: neededMinutes ?? 1, minutesLeft };
  }

  if (input.hasTranscript) return { kind: 'transcribed', neededMinutes, minutesLeft };

  return { kind: 'ready', neededMinutes, minutesLeft };
}
