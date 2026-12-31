import { addCohortMember, postCohortAnnouncement } from './cohorts';
import {
  markLessonComplete,
  removeCourseMember,
  resetCourseProgress,
  revokeCourseInvite,
  sendCourseInvite
} from './courses';
import { createLesson } from './lessons';
import { uploadVideo } from './media';
import { addStudent, enrollStudent, removeStudent, updateStudent } from './students';

export const creates = [
  enrollStudent,
  addStudent,
  updateStudent,
  removeStudent,
  removeCourseMember,
  sendCourseInvite,
  revokeCourseInvite,
  resetCourseProgress,
  markLessonComplete,
  createLesson,
  uploadVideo,
  addCohortMember,
  postCohortAnnouncement
];
