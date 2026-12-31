import type { ZObject } from 'zapier-platform-core';

import { apiRoute } from './api';

export type AudienceMember = { id: number; profileId: string | null; name: string; email: string };

export const STUDENT_SAMPLE = {
  id: 1042,
  profileId: '000000b1-0000-4000-8000-0000000000b1',
  name: 'Alex Johnson',
  email: 'student@example.com'
};

export const STUDENT_OUTPUT_FIELDS: Array<{ key: string; label: string; type?: 'integer' }> = [
  { key: 'id', label: 'Audience ID', type: 'integer' },
  { key: 'profileId', label: 'Profile ID' },
  { key: 'name', label: 'Name' },
  { key: 'email', label: 'Email' }
];

export async function findStudentByEmail(z: ZObject, email: string): Promise<AudienceMember | null> {
  const response = await z.request({ ...apiRoute('findStudents'), params: { email: email.trim() } });
  const members = response.data.data as AudienceMember[];

  return members[0] ?? null;
}

export async function requireStudentByEmail(z: ZObject, email: string): Promise<AudienceMember> {
  const member = await findStudentByEmail(z, email);

  if (!member) {
    throw new z.errors.Error(`No student in your organization has the email ${email}`, 'NotFound', 404);
  }

  return member;
}

export const STUDENT_ROLE_ID = 3;

export type CoursePersonInvitation = {
  kind: 'org_invite' | 'course_invite' | 'email_only_member';
  groupMemberId: string | null;
  orgInviteId: string | null;
  courseInviteId: string | null;
  courseIds: string[];
};

export type CoursePerson = {
  id: string;
  roleId: number | null;
  membership?: 'joined' | 'invited';
  invitation?: CoursePersonInvitation | null;
};

/** The course's joined member with this email, else their pending invite, else null. */
export async function findCoursePerson(z: ZObject, courseId: string, email: string): Promise<CoursePerson | null> {
  const response = await z.request({ ...apiRoute('findCourseMembers', { courseId }), params: { email } });
  const [person] = response.data.data as CoursePerson[];

  return person ?? null;
}

export async function requireCourseMemberId(z: ZObject, courseId: string, email: string): Promise<string> {
  const member = await findCoursePerson(z, courseId, email);

  if (!member) {
    throw new z.errors.Error(`${email} is not enrolled in this course`, 'NotFound', 404);
  }

  if (member.membership === 'invited') {
    throw new z.errors.Error(`${email} was invited to this course but hasn't joined it yet`, 'InvalidInput', 400);
  }

  if (member.roleId !== STUDENT_ROLE_ID) {
    throw new z.errors.Error(
      `${email} is an admin or tutor in this course. This action only changes students.`,
      'InvalidInput',
      400
    );
  }

  return member.id;
}
