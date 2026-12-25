import { describe, expect, it } from 'vitest';
import {
  getFailedRunSnackbarKey,
  getTranscriptionMenuState,
  type TranscriptionStateInput
} from './transcription-state';

const base: TranscriptionStateInput = {
  canTranscribe: true,
  isLinkedVideo: false,
  isTranscribing: false,
  hasTranscript: false,
  durationSeconds: 12 * 60 - 5,
  summary: { enabled: true, availableMinutes: 30 }
};

describe('getTranscriptionMenuState', () => {
  it('hides the item for videos that cannot be transcribed', () => {
    expect(getTranscriptionMenuState({ ...base, canTranscribe: false })).toEqual({ kind: 'hidden' });
  });

  it('shows the off state while the organization has transcription turned off', () => {
    expect(getTranscriptionMenuState({ ...base, summary: { enabled: false, availableMinutes: 30 } })).toEqual({
      kind: 'off'
    });
  });

  it('offers to transcribe with the minutes the video will use', () => {
    expect(getTranscriptionMenuState(base)).toEqual({ kind: 'ready', neededMinutes: 12, minutesLeft: 30 });
  });

  it('shows the out-of-minutes state when the video needs more than is left', () => {
    const state = getTranscriptionMenuState({ ...base, summary: { enabled: true, availableMinutes: 5 } });

    expect(state).toEqual({ kind: 'exhausted', neededMinutes: 12, minutesLeft: 5 });
  });

  it('treats an unknown duration as at least one minute', () => {
    const input = { ...base, durationSeconds: null };

    expect(getTranscriptionMenuState(input)).toEqual({ kind: 'ready', neededMinutes: null, minutesLeft: 30 });
    expect(getTranscriptionMenuState({ ...input, summary: { enabled: true, availableMinutes: 0 } })).toMatchObject({
      kind: 'exhausted'
    });
  });

  it('offers to re-transcribe a video that has a transcript', () => {
    expect(getTranscriptionMenuState({ ...base, hasTranscript: true })).toMatchObject({ kind: 'transcribed' });
  });

  it('never limits an unlimited plan', () => {
    const state = getTranscriptionMenuState({ ...base, summary: { enabled: true, availableMinutes: null } });

    expect(state).toEqual({ kind: 'ready', neededMinutes: 12, minutesLeft: null });
  });

  it('lets linked videos fetch captions whatever the setting', () => {
    const state = getTranscriptionMenuState({ ...base, isLinkedVideo: true, summary: null });

    expect(state).toEqual({ kind: 'ready', neededMinutes: null, minutesLeft: null });
  });

  it('reports a running transcription before anything else', () => {
    expect(getTranscriptionMenuState({ ...base, isTranscribing: true, summary: null })).toEqual({
      kind: 'transcribing'
    });
  });
});

describe('getFailedRunSnackbarKey', () => {
  it('names the exhausted minutes when a requested run was refused for them', () => {
    expect(getFailedRunSnackbarKey({ status: 'failed', error: { code: 'TRANSCRIPTION_MINUTES_EXHAUSTED' } })).toBe(
      'snackbar.media_manager.transcription_minutes_exhausted'
    );
  });

  it('reports any other failed run as a failed transcription', () => {
    expect(getFailedRunSnackbarKey({ status: 'failed', error: { code: 'TRANSCRIPTION_DURATION_UNKNOWN' } })).toBe(
      'snackbar.media_manager.transcription_failed'
    );
  });

  it('says nothing for a run that did not fail', () => {
    expect(getFailedRunSnackbarKey({ status: 'canceled', error: null })).toBeNull();
  });
});
