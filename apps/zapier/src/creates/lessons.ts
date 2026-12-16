import { defineCreate, defineInputFields, type ZObject } from 'zapier-platform-core';
import type { TPublicApiLessonResponse } from '@cio/utils/validation/public-api';

import { apiRoute } from '../lib/api';
import { readErrorReason } from '../lib/errors';
import { courseField } from '../lib/fields';
import { readString } from '../lib/records';
import { uploadVideoFromFile, videoFileHelpText } from '../lib/video-upload';

type PaginatedBody<T> = { data: T[]; pagination: { total: number } };

const LESSON_SAMPLE = {
  id: '000000f1-0000-4000-8000-0000000000f1',
  title: 'Week 1: Getting started',
  slug: 'week-1-getting-started',
  order: 4,
  sectionId: '000000f3-0000-4000-8000-0000000000f3',
  isUnlocked: false,
  public: false,
  videos: [{ type: 'upload', assetId: '000000a1-0000-4000-8000-0000000000a1' }]
};

async function findLastSectionId(z: ZObject, courseId: string): Promise<string | undefined> {
  const first = await z.request({ ...apiRoute('listSections', { courseId }), params: { limit: '1' } });
  const sectionCount = (first.data as PaginatedBody<{ id: string }>).pagination.total;

  if (sectionCount === 0) return undefined;

  const last = await z.request({
    ...apiRoute('listSections', { courseId }),
    params: { limit: '1', page: String(sectionCount) }
  });

  return (last.data as PaginatedBody<{ id: string }>).data[0]?.id;
}

async function addLessonNote(z: ZObject, courseId: string, lesson: TPublicApiLessonResponse, content: string) {
  try {
    await z.request({
      ...apiRoute('addLessonBlock', { courseId, lessonId: lesson.id }),
      body: { type: 'note', content }
    });
  } catch (error) {
    const reason = readErrorReason(error);

    throw new z.errors.Error(
      `The lesson "${lesson.title}" was created, but its content could not be saved: ${reason}. Add the content in ClassroomIO, or delete the lesson before replaying this step.`,
      'LessonContentNotSaved',
      400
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
        helpText: 'The lesson note, as HTML or plain text. Unsafe HTML is removed when it is saved.'
      },
      { key: 'videoFile', label: 'Video', type: 'file', required: false, helpText: videoFileHelpText },
      {
        key: 'isUnlocked',
        label: 'Release to Students',
        type: 'boolean',
        default: 'false',
        required: false,
        helpText: 'Leave off to hold the lesson back until a tutor releases it in ClassroomIO.'
      }
    ]),
    perform: async (z, bundle) => {
      const courseId = String(bundle.inputData.courseId);
      const sectionId = readString(bundle.inputData.sectionId) ?? (await findLastSectionId(z, courseId));
      const videoFile = readString(bundle.inputData.videoFile);
      const video = videoFile ? await uploadVideoFromFile(z, videoFile) : undefined;
      const response = await z.request({
        ...apiRoute('createLesson', { courseId }),
        body: {
          title: String(bundle.inputData.title).trim(),
          sectionId,
          isUnlocked: bundle.inputData.isUnlocked === true,
          videos: video ? [{ type: 'upload', assetId: video.assetId }] : undefined
        }
      });
      const lesson = response.data.data as TPublicApiLessonResponse;
      const content = readString(bundle.inputData.content);

      if (content) {
        await addLessonNote(z, courseId, lesson, content);
      }

      return lesson;
    },
    sample: LESSON_SAMPLE
  }
});
