import { defineCreate, defineInputFields, type ZObject } from 'zapier-platform-core';

import { apiRoute } from '../lib/api';
import { courseField, studentEmailField } from '../lib/fields';
import { type CoursePersonInvitation, findCoursePerson, requireCourseMemberId, STUDENT_ROLE_ID } from '../lib/lookups';

const SINGLE_INVITE_PRESET = 'MULTI_USE_7D';

const REMOVED_MEMBER_FIELDS = {
  id: null,
  groupId: null,
  roleId: null,
  profileId: null,
  createdAt: null,
  assignedStudentId: null,
  certificateEarnedAt: null,
  certificationEmailSentAt: null
};

async function revokePendingInvite(z: ZObject, courseId: string, email: string, invitation: CoursePersonInvitation) {
  if (invitation.kind === 'email_only_member' && invitation.groupMemberId) {
    await z.request(apiRoute('removeCourseMember', { courseId, memberId: invitation.groupMemberId }));

    return invitation.groupMemberId;
  }

  const inviteId =
    invitation.kind === 'course_invite'
      ? invitation.courseInviteId
      : invitation.courseIds.includes(courseId)
        ? invitation.orgInviteId
        : null;

  if (!inviteId) {
    throw new z.errors.Error(
      `${email} was invited to this course through a cohort. Remove them from the cohort's invite in ClassroomIO.`,
      'InvalidInput',
      400
    );
  }

  await z.request(apiRoute('revokeCourseInvite', { courseId, inviteId }));

  return inviteId;
}

export const removeCourseMember = defineCreate({
  key: 'remove_course_member',
  noun: 'Enrollment',
  display: {
    label: 'Remove Student From Course',
    description:
      'Removes a student from one course, or cancels their course invite, and keeps them in your organization.'
  },
  operation: {
    inputFields: defineInputFields([courseField, studentEmailField]),
    perform: async (z, bundle) => {
      const courseId = String(bundle.inputData.courseId);
      const email = String(bundle.inputData.email).trim();
      const person = await findCoursePerson(z, courseId, email);

      if (!person) {
        return { outcome: 'not_enrolled', ...REMOVED_MEMBER_FIELDS, email, inviteId: null };
      }

      if (person.roleId !== STUDENT_ROLE_ID) {
        throw new z.errors.Error(
          `${email} is an admin or tutor in this course. This action only changes students.`,
          'InvalidInput',
          400
        );
      }

      if (person.membership === 'invited' && person.invitation) {
        const inviteId = await revokePendingInvite(z, courseId, email, person.invitation);

        return { outcome: 'invite_revoked', ...REMOVED_MEMBER_FIELDS, email, inviteId };
      }

      const response = await z.request(apiRoute('removeCourseMember', { courseId, memberId: person.id }));

      return { outcome: 'removed', ...response.data.data, inviteId: null };
    },
    sample: {
      outcome: 'removed',
      id: '000000d1-0000-4000-8000-0000000000d1',
      groupId: '000000c1-0000-4000-8000-0000000000c1',
      roleId: 3,
      profileId: '000000b1-0000-4000-8000-0000000000b1',
      email: 'student@example.com',
      createdAt: '2026-10-01T00:00:00.000Z',
      assignedStudentId: null,
      certificateEarnedAt: null,
      certificationEmailSentAt: null,
      inviteId: null
    },
    outputFields: [
      { key: 'outcome', label: 'Outcome (removed, invite_revoked or not_enrolled)' },
      { key: 'inviteId', label: 'Cancelled Invite ID' }
    ]
  }
});

const FAILED_INVITE_STATUSES = new Set(['archived', 'over_seat_limit', 'invalid_email']);

export const sendCourseInvite = defineCreate({
  key: 'send_course_invite',
  noun: 'Invite',
  display: { label: 'Send Course Invite', description: 'Emails an invite to join a course.' },
  operation: {
    inputFields: defineInputFields([
      courseField,
      {
        key: 'emails',
        label: 'Emails',
        list: true,
        required: true,
        helpText:
          'Each address gets the course on its organization invite; people who already joined are enrolled, and admins and tutors are skipped.'
      }
    ]),
    perform: async (z, bundle) => {
      const emails = (bundle.inputData.emails as string[]).map((email) => email.trim()).filter(Boolean);
      const response = await z.request({
        ...apiRoute('sendCourseInvite', { courseId: String(bundle.inputData.courseId) }),
        body: { preset: SINGLE_INVITE_PRESET, recipientEmails: emails, allowedEmails: emails, sendEmail: true }
      });
      const data = response.data.data as {
        recipients?: Array<{ email: string; status: string }>;
        delivery?: {
          requested: number;
          sent: number;
          failed: number;
          failures: Array<{ email: string; error: string }>;
        };
      };
      const refused = (data.recipients ?? []).filter((recipient) => FAILED_INVITE_STATUSES.has(recipient.status));

      if (refused.length > 0) {
        const detail = refused.map((recipient) => `${recipient.email}: ${recipient.status}`).join('; ');
        throw new z.errors.Error(`ClassroomIO could not invite ${detail}`, 'InviteSkipped', 422);
      }

      const failed = data.delivery?.failed ?? 0;

      if (failed > 0) {
        const failures = data.delivery?.failures ?? [];
        const detail = failures.map((failure) => `${failure.email}: ${failure.error}`).join('; ');
        throw new z.errors.Error(
          `ClassroomIO could not email ${failed} invite${failed === 1 ? '' : 's'}${detail ? ` (${detail})` : ''}`,
          'EmailError',
          502
        );
      }

      return data;
    },
    sample: {
      mode: 'bulk',
      invites: [],
      inviteLink: null,
      recipients: [
        {
          email: 'student@example.com',
          status: 'invited',
          inviteId: '000000e1-0000-4000-8000-0000000000e1',
          inviteKind: 'organization',
          inviteLink: 'https://acme.myclassroomio.com/invite/token'
        }
      ],
      duplicatesSkipped: [],
      delivery: { requested: 1, sent: 1, failed: 0, failures: [] }
    }
  }
});

export const revokeCourseInvite = defineCreate({
  key: 'revoke_course_invite',
  noun: 'Invite',
  display: {
    label: 'Revoke Course Invite',
    description: 'Removes this course from a pending invite, or cancels a course invite link so it stops working.'
  },
  operation: {
    inputFields: defineInputFields([
      courseField,
      {
        key: 'inviteId',
        label: 'Invite',
        dynamic: 'course_invite_list.id.label',
        required: true,
        helpText:
          'Pick an invite link, or pass an organization invite id from Send Course Invite or Enroll Student to remove just this course from it.'
      }
    ]),
    perform: async (z, bundle) => {
      const response = await z.request({
        ...apiRoute('revokeCourseInvite', {
          courseId: String(bundle.inputData.courseId),
          inviteId: String(bundle.inputData.inviteId)
        })
      });

      return response.data.data;
    },
    sample: { id: '000000e1-0000-4000-8000-0000000000e1', status: 'REVOKED', isRevoked: true }
  }
});

export const resetCourseProgress = defineCreate({
  key: 'reset_course_progress',
  noun: 'Progress',
  display: {
    label: 'Reset Student Course Progress',
    description: "Clears a student's progress in a course and keeps them enrolled. This can't be undone."
  },
  operation: {
    inputFields: defineInputFields([courseField, studentEmailField]),
    perform: async (z, bundle) => {
      const courseId = String(bundle.inputData.courseId);
      const memberId = await requireCourseMemberId(z, courseId, String(bundle.inputData.email));
      const response = await z.request({
        ...apiRoute('resetCourseProgress', { courseId, memberId })
      });

      return response.data.data;
    },
    sample: {
      lessonCompletion: 1,
      lessonVideoProgress: 0,
      submissions: 0,
      groupAttendance: 0,
      lessonComments: 0,
      courseNewsfeed: 0,
      courseNewsfeedComments: 0,
      courseCertificateIssues: 0,
      courseCompletionRecords: 0,
      aiChatConversations: 0
    }
  }
});

export const markLessonComplete = defineCreate({
  key: 'mark_lesson_complete',
  noun: 'Lesson Completion',
  display: { label: 'Mark Lesson Complete', description: 'Marks a lesson complete for a student.' },
  operation: {
    inputFields: defineInputFields([
      courseField,
      { key: 'lessonId', label: 'Lesson', dynamic: 'lesson_list.id.title', required: true },
      studentEmailField
    ]),
    perform: async (z, bundle) => {
      const courseId = String(bundle.inputData.courseId);
      const memberId = await requireCourseMemberId(z, courseId, String(bundle.inputData.email));
      const response = await z.request({
        ...apiRoute('setLessonCompletion', { courseId, memberId, lessonId: String(bundle.inputData.lessonId) }),
        body: { isComplete: true }
      });

      return response.data.data;
    },
    sample: {
      lessonId: '000000f1-0000-4000-8000-0000000000f1',
      memberId: '000000d1-0000-4000-8000-0000000000d1',
      isComplete: true,
      updatedAt: '2026-10-01T00:00:00.000Z'
    }
  }
});
