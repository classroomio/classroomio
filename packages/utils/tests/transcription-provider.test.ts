import { describe, expect, it } from 'vitest';

import { isTranscriptionConfigured } from '../src/functions/transcription-provider';

describe('isTranscriptionConfigured', () => {
  it('is false without an AssemblyAI key', () => {
    expect(isTranscriptionConfigured({})).toBe(false);
    expect(isTranscriptionConfigured({ ASSEMBLYAI_API_KEY: '' })).toBe(false);
  });

  it('is true with an AssemblyAI key', () => {
    expect(isTranscriptionConfigured({ ASSEMBLYAI_API_KEY: 'key' })).toBe(true);
  });

  it('ignores an OpenAI key', () => {
    expect(isTranscriptionConfigured({ OPENAI_API_KEY: 'key' })).toBe(false);
  });
});
