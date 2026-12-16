import { QUEUE_DEFAULTS, QUEUE_NAMES } from '@cio/jobs';
import { describe, expect, it } from 'vitest';

describe('media-transcribe queue defaults', () => {
  it('retries a transcription at most once, since every attempt is a paid Whisper request', () => {
    expect(QUEUE_DEFAULTS[QUEUE_NAMES.mediaTranscribe].attempts).toBe(2);
  });
});
