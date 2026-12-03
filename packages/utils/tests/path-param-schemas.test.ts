import { describe, expect, it } from 'vitest';

import { ZAssetGetParam, ZAssetUsageParams } from '../src/validation/assets/assets';
import {
  ZCourseDeleteParam,
  ZCourseDownloadParam,
  ZCourseGetParam,
  ZCourseProgressParam,
  ZCourseUpdateParam,
  ZCourseUserAnalyticsParam
} from '../src/validation/course/course';
import { ZTemplatePreviewParam } from '../src/validation/course/course-template';
import { ZCourseInviteAuditParam, ZCourseInviteParam, ZCourseInviteRevokeParam } from '../src/validation/course/invite';
import { ZCourseMembersMemberParam, ZCourseMembersParam } from '../src/validation/course/people';
import { ZCourseSectionGetParam } from '../src/validation/course/section';
import { ZExerciseGetParam } from '../src/validation/exercise/exercise';
import { ZExerciseVideoRecordingParam } from '../src/validation/exercise/video-recording';
import { ZLessonCommentGetParam, ZLessonGetParam, ZLessonHistoryParam } from '../src/validation/lesson/lesson';
import { ZNewsfeedCommentGetParam, ZNewsfeedGetParam } from '../src/validation/newsfeed/newsfeed';
import { ZSubmissionGetParam } from '../src/validation/submission/submission';
import { ZNumericId } from '../src/validation/shared/id';

const ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';

const uuidParamSchemas = [
  ['ZAssetGetParam', ZAssetGetParam, { assetId: ID }],
  ['ZAssetUsageParams', ZAssetUsageParams, { assetId: ID }],
  ['ZCourseGetParam', ZCourseGetParam, { courseId: ID }],
  ['ZCourseDownloadParam', ZCourseDownloadParam, { courseId: ID }],
  ['ZCourseUpdateParam', ZCourseUpdateParam, { courseId: ID }],
  ['ZCourseDeleteParam', ZCourseDeleteParam, { courseId: ID }],
  ['ZCourseProgressParam', ZCourseProgressParam, { courseId: ID }],
  ['ZCourseUserAnalyticsParam', ZCourseUserAnalyticsParam, { courseId: ID, userId: ID }],
  ['ZTemplatePreviewParam', ZTemplatePreviewParam, { templateId: ID }],
  ['ZCourseInviteParam', ZCourseInviteParam, { courseId: ID }],
  ['ZCourseInviteRevokeParam', ZCourseInviteRevokeParam, { courseId: ID, inviteId: ID }],
  ['ZCourseInviteAuditParam', ZCourseInviteAuditParam, { courseId: ID, inviteId: ID }],
  ['ZCourseMembersParam', ZCourseMembersParam, { courseId: ID }],
  ['ZCourseMembersMemberParam', ZCourseMembersMemberParam, { courseId: ID, memberId: ID }],
  ['ZCourseSectionGetParam', ZCourseSectionGetParam, { sectionId: ID }],
  ['ZExerciseGetParam', ZExerciseGetParam, { exerciseId: ID }],
  ['ZExerciseVideoRecordingParam', ZExerciseVideoRecordingParam, { exerciseId: ID, questionId: '7' }],
  ['ZLessonGetParam', ZLessonGetParam, { lessonId: ID }],
  ['ZLessonHistoryParam', ZLessonHistoryParam, { courseId: ID, lessonId: ID }],
  ['ZNewsfeedGetParam', ZNewsfeedGetParam, { feedId: ID }],
  ['ZSubmissionGetParam', ZSubmissionGetParam, { submissionId: ID }]
] as const;

describe('path param schemas that take a uuid', () => {
  it.each(uuidParamSchemas)('%s accepts well-formed ids', (_name, schema, valid) => {
    expect(schema.safeParse(valid).success).toBe(true);
  });

  it.each(uuidParamSchemas)('%s rejects a malformed id in every field', (_name, schema, valid) => {
    for (const key of Object.keys(valid)) {
      if (key === 'questionId') continue;
      expect(schema.safeParse({ ...valid, [key]: 'not-a-uuid' }).success).toBe(false);
      expect(schema.safeParse({ ...valid, [key]: '' }).success).toBe(false);
    }
  });
});

describe('path param schemas that take a bigint id', () => {
  it.each([
    ['ZLessonCommentGetParam', ZLessonCommentGetParam],
    ['ZNewsfeedCommentGetParam', ZNewsfeedCommentGetParam]
  ])('%s accepts positive integers and rejects anything else', (_name, schema) => {
    expect(schema.safeParse({ commentId: '42' }).success).toBe(true);

    for (const bad of ['abc', '', '0', '-1', '1.5', '9007199254740993']) {
      expect(schema.safeParse({ commentId: bad }).success).toBe(false);
    }
  });
});

describe('ZNumericId', () => {
  it('matches isValidNumericId', () => {
    expect(ZNumericId.safeParse('7').success).toBe(true);
    expect(ZNumericId.safeParse('seven').success).toBe(false);
  });
});
