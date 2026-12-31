import { QUEUE_DEFAULTS, QUEUE_NAMES } from '@cio/jobs';
import { describe, expect, it } from 'vitest';

describe('media-transcribe queue defaults', () => {
  it('retries a transcription at most once, since a retry resumes the stored AssemblyAI transcript', () => {
    expect(QUEUE_DEFAULTS[QUEUE_NAMES.mediaTranscribe].attempts).toBe(2);
  });
});
