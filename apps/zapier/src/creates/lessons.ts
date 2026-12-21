import { defineCreate, defineInputFields, type ZObject } from 'zapier-platform-core';
import type { TPublicApiLessonResponse } from '@cio/utils/validation/public-api';

import { apiRoute } from '../lib/api';
import { readErrorReason } from '../lib/errors';
import { courseField } from '../lib/fields';
import { toHtmlContent } from '../lib/html';
import { readBoolean, readString } from '../lib/records';
import { uploadVideoFromFile } from '../lib/video-upload';

type PaginatedBody<T> = { data: T[]; pagination: { total: number } };

const LESSON_VIDEO_HELP_TEXT =
  'An MP4, MOV, AVI or MKV file, or a link to one. Zapier gives each step 30 seconds, so a long recording may time out before it finishes uploading. For those, add an Upload Video to Media Library step with Video URL, then add the video to the lesson in ClassroomIO.';

const LESSON_SAMPLE = {
  id: '000000f1-0000-4000-8000-0000000000f1',
  title: 'Week 1: Getting started',
  slug: 'week-1-getting-started',
  order: 4,
  sectionId: '000000f3-0000-4000-8000-0000000000f3',
  isUnlocked: true,
  public: false,
  videos: [{ type: 'upload', assetId: '000000a1-0000-4000-8000-0000000000a1' }]
};

async function findLastSectionId(z: ZObject, courseId: string): Promise<string | undefined> {
  const route = apiRoute('listSections', { courseId });
  const first = await z.request({ ...route, params: { limit: '1' } });
  const sectionCount = (first.data as PaginatedBody<{ id: string }>).pagination.total;

  if (sectionCount === 0) return undefined;

  const last = await z.request({
    ...route,
    params: { limit: '1', page: String(sectionCount) }
  });

  return (last.data as PaginatedBody<{ id: string }>).data[0]?.id;
}

async function addLessonNote(
  z: ZObject,
  courseId: string,
  lesson: TPublicApiLessonResponse,
  content: string,
  releasePending: boolean
) {
  const route = apiRoute('addLessonBlock', { courseId, lessonId: lesson.id });
  const html = toHtmlContent(content);
  const body = { type: 'note', content: html };

  try {
    await z.request({ ...route, body });
  } catch (error) {
    const reason = readErrorReason(error);
    const recovery = releasePending
      ? 'Add the content in ClassroomIO and release the lesson there.'
      : 'Add the content in ClassroomIO.';

    throw new z.errors.HaltedError(
      `The lesson "${lesson.title}" was created, but its content could not be saved: ${reason}. ${recovery}`
    );
  }
}

async function releaseLesson(
  z: ZObject,
  courseId: string,
  lesson: TPublicApiLessonResponse
): Promise<TPublicApiLessonResponse> {
  const route = apiRoute('updateLesson', { courseId, lessonId: lesson.id });
  const body = { isUnlocked: true };

  try {
    const response = await z.request({ ...route, body });

    return response.data.data as TPublicApiLessonResponse;
  } catch (error) {
    const reason = readErrorReason(error);

    throw new z.errors.HaltedError(
      `The lesson "${lesson.title}" was created and its content saved, but it could not be released to students: ${reason}. Release it in ClassroomIO.`
    );
  }
}

export const createLesson = defineCreate({
  key: 'create_lesson',
  noun: 'Lesson',
  display: {
    label: 'Create Lesson',
    description: 'Adds a lesson to the end of a course, with optional content and video.'
  },
  operation: {
    inputFields: defineInputFields([
      courseField,
      {
        key: 'sectionId',
        label: 'Section',
        dynamic: 'section_list.id.title',
        required: false,
        helpText: "Leave empty to add the lesson to the course's last section."
      },
      { key: 'title', label: 'Title', required: true },
      {
        key: 'content',
        label: 'Content',
        type: 'text',
        required: false,
        helpText:
          'The lesson note, as HTML or plain text. It appears below the video. Line breaks you type are kept. Unsafe HTML is removed when it is saved.'
      },
      { key: 'videoFile', label: 'Video', type: 'file', required: false, helpText: LESSON_VIDEO_HELP_TEXT },
      {
        key: 'isUnlocked',
        label: 'Release to Students',
        type: 'boolean',
        default: 'true',
        required: false,
        helpText: 'Turn off to hold the lesson back until a tutor releases it in ClassroomIO.'
      }
    ]),
    perform: async (z, bundle) => {
      const suppliedIsUnlocked: unknown = bundle.inputData.isUnlocked;
      const parsedIsUnlocked = readBoolean(suppliedIsUnlocked);
      const isUnlockedOmitted =
        suppliedIsUnlocked === undefined ||
        suppliedIsUnlocked === null ||
        (typeof suppliedIsUnlocked === 'string' && suppliedIsUnlocked.trim() === '');

      if (parsedIsUnlocked === undefined && !isUnlockedOmitted) {
        throw new z.errors.Error(
          'Release to Students must be true or false. Set it to true or false and try again; no lesson was created.',
          'InvalidInput',
          400
        );
      }

      const isUnlocked = parsedIsUnlocked ?? true;
      const courseId = String(bundle.inputData.courseId);
      const sectionId = readString(bundle.inputData.sectionId) ?? (await findLastSectionId(z, courseId));
      const videoFile = readString(bundle.inputData.videoFile);
      const video = videoFile ? await uploadVideoFromFile(z, videoFile) : undefined;
      const route = apiRoute('createLesson', { courseId });
      const title = String(bundle.inputData.title).trim();
      const videos = video ? [{ type: 'upload', assetId: video.assetId }] : undefined;
      const content = readString(bundle.inputData.content);
      const createdIsUnlocked = content ? false : isUnlocked;
      const body = { title, sectionId, isUnlocked: createdIsUnlocked, videos };

      let response;

      try {
        response = await z.request({ ...route, body });
      } catch (error) {
        if (!video) throw error;

        const reason = readErrorReason(error);

        throw new z.errors.HaltedError(
          `The video was uploaded as assetId ${video.assetId}, but the lesson "${title}" could not be created: ${reason} Do not upload it again; create the lesson in ClassroomIO and attach that video from the media library.`
        );
      }

      const lesson = response.data.data as TPublicApiLessonResponse;

      if (content) {
        const releasePending = isUnlocked;

        await addLessonNote(z, courseId, lesson, content, releasePending);

        if (releasePending) {
          return releaseLesson(z, courseId, lesson);
        }
      }

      return lesson;
    },
    sample: LESSON_SAMPLE
  }
});
