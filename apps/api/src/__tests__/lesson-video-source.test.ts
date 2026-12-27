import { describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';

vi.mock('@cio/core/services/agent/lesson-blocks', () => ({
  listWrittenLessonBlocks: async () => [
    { content: '<p>Photosynthesis turns light into sugar.</p>' },
    { content: '<p>Chlorophyll absorbs the light.</p>' },
    { label: 'Diagram: chloroplast' }
  ]
}));

import { canonicalJson, signReceiptPayload, verifyServiceReceipt } from '@api/services/lesson-video/receipt';
import { buildLessonVideoSource, lessonVideoGenerationKey } from '@api/services/lesson-video/source';

const base = { organizationId: 'org-1', lessonTitle: 'Photosynthesis', courseTitle: 'Biology 101' };

describe('lesson video content hash', () => {
  it('is stable for the same lesson text', async () => {
    const first = await buildLessonVideoSource({ ...base, lessonId: 'lesson-1', language: 'en' });
    const second = await buildLessonVideoSource({ ...base, lessonId: 'lesson-1', language: 'en' });

    expect(first.hash).toBe(second.hash);
    expect(first.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.text).toContain('Photosynthesis turns light into sugar.');
    expect(first.text).toContain('Diagram: chloroplast');
  });

  it('changes when only the lesson title, the course title, the lesson or the language changes', async () => {
    const original = await buildLessonVideoSource({ ...base, lessonId: 'lesson-1', language: 'en' });
    const retitled = await buildLessonVideoSource({
      ...base,
      lessonTitle: 'Leaves',
      lessonId: 'lesson-1',
      language: 'en'
    });
    const renamedCourse = await buildLessonVideoSource({
      ...base,
      courseTitle: 'Botany',
      lessonId: 'lesson-1',
      language: 'en'
    });
    const otherLesson = await buildLessonVideoSource({ ...base, lessonId: 'lesson-2', language: 'en' });
    const otherLanguage = await buildLessonVideoSource({ ...base, lessonId: 'lesson-1', language: 'de' });

    const hashes = [original, retitled, renamedCourse, otherLesson, otherLanguage].map((source) => source.hash);

    expect(new Set(hashes).size).toBe(5);
  });

  it('never shares a row between two lessons with identical bodies in one organization', async () => {
    const lessonA = await buildLessonVideoSource({
      ...base,
      lessonTitle: 'Same',
      lessonId: 'lesson-a',
      language: 'en'
    });
    const lessonB = await buildLessonVideoSource({
      ...base,
      lessonTitle: 'Same',
      lessonId: 'lesson-b',
      language: 'en'
    });

    expect(lessonA.hash).not.toBe(lessonB.hash);
    expect(lessonA.text).toBe(lessonB.text);
  });
});

describe('service usage receipt', () => {
  const key = 'service-key';
  const payload = {
    v: 1,
    videoId: 'video-1',
    organizationId: 'org-1',
    lessonId: 'lesson-1',
    generatedAt: '2026-12-19T09:00:00.000Z',
    llm: { provider: 'example', model: 'example-model', promptTokens: 2100, completionTokens: 900 },
    tts: { provider: 'example', model: 'example-voice', characters: 1317 }
  };

  it('signs the same bytes whatever the key order', () => {
    const reordered = {
      tts: payload.tts,
      llm: payload.llm,
      generatedAt: payload.generatedAt,
      lessonId: payload.lessonId,
      organizationId: payload.organizationId,
      videoId: payload.videoId,
      v: payload.v
    };

    expect(canonicalJson(reordered)).toBe(canonicalJson(payload));
  });

  it('accepts a receipt signed with the service key', () => {
    const signature = createHmac('sha256', key).update(canonicalJson(payload)).digest('hex');

    expect(verifyServiceReceipt({ receipt: payload, signature }, key)).toEqual({ payload, signature });
  });

  it('rejects a receipt signed with another key or edited after signing', () => {
    const signature = signReceiptPayload(payload, 'other-key');
    const edited = { ...payload, tts: { ...payload.tts, characters: 0 } };

    expect(verifyServiceReceipt({ receipt: payload, signature }, key)).toBeNull();
    expect(verifyServiceReceipt({ receipt: edited, signature: signReceiptPayload(payload, key) }, key)).toBeNull();
    expect(verifyServiceReceipt({ receipt: payload, signature: 'not-hex' }, key)).toBeNull();
    expect(verifyServiceReceipt(null, key)).toBeNull();
  });
});

describe('lesson video generation key', () => {
  const request = { contentHash: 'a'.repeat(64), theme: 'chalkboard', voice: 'cloud' as const };

  it('is stable for one request, so an honest retry is the same generation', () => {
    expect(lessonVideoGenerationKey(request)).toBe(lessonVideoGenerationKey({ ...request }));
    expect(lessonVideoGenerationKey(request)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes with the look, the voice or the lesson text, the fields the service compares', () => {
    const base = lessonVideoGenerationKey(request);

    expect(lessonVideoGenerationKey({ ...request, theme: 'sketch' })).not.toBe(base);
    expect(lessonVideoGenerationKey({ ...request, voice: 'browser' })).not.toBe(base);
    expect(lessonVideoGenerationKey({ ...request, contentHash: 'b'.repeat(64) })).not.toBe(base);
  });
});
