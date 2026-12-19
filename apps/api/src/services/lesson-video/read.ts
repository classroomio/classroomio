import { getLatestLessonVideoForLesson, listLessonVideoClips } from '@cio/db/queries/lesson-video';
import type { TLessonVideo, TLessonVideoClip } from '@cio/db/types';
import type { TLessonVideoLanguage } from '@cio/utils/validation/lesson-video';

export interface LessonVideoScriptView {
  videoId: string;
  title: string;
  language: string;
  scriptVersion: string;
  createdAt: string;
  script: unknown[];
  clips: { segmentIndex: number; durationMs: number; words: unknown[] }[];
}

export interface LessonVideoRecord {
  video: TLessonVideo;
  clips: TLessonVideoClip[];
}

/** The newest stored script for a lesson, used by the reader endpoints and MCP. */
export async function getLessonVideoRecord(input: {
  organizationId: string;
  lessonId: string;
  language: TLessonVideoLanguage;
}): Promise<LessonVideoRecord | null> {
  const video = await getLatestLessonVideoForLesson(input);

  if (!video) return null;

  const clips = await listLessonVideoClips(video.id);

  return { video, clips };
}

export function toScriptView(record: LessonVideoRecord): LessonVideoScriptView {
  return {
    videoId: record.video.id,
    title: record.video.title ?? '',
    language: record.video.language,
    scriptVersion: record.video.scriptVersion,
    createdAt: record.video.createdAt,
    script: (record.video.script as unknown[]) ?? [],
    clips: record.clips.map((clip) => ({
      segmentIndex: clip.segmentIndex,
      durationMs: clip.durationMs,
      words: clip.words
    }))
  };
}

export async function getLessonVideoClipBuffer(input: {
  organizationId: string;
  lessonId: string;
  language: TLessonVideoLanguage;
  segmentIndex: number;
}): Promise<{ audio: Buffer; mimeType: string } | null> {
  const record = await getLessonVideoRecord(input);

  if (!record) return null;

  const clip = record.clips.find((candidate) => candidate.segmentIndex === input.segmentIndex);

  if (!clip) return null;

  return { audio: Buffer.from(clip.audioBase64, 'base64'), mimeType: clip.mimeType };
}
