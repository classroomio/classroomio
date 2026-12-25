import nock from 'nock';
import { createAppTester } from 'zapier-platform-core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import App from '../src/index';

const API_ORIGIN = 'https://api.example.test';
const appTester = createAppTester(App);

beforeAll(() => {
  process.env.CIO_API_ORIGIN = API_ORIGIN;
  process.env.CIO_APP_ORIGIN = 'https://app.example.test';
});

afterEach(() => nock.cleanAll());

describe('creates and actions', () => {
  describe('enroll_student', () => {
    it('enrolls student successfully', async () => {
      const scope = nock(API_ORIGIN)
        .post('/public-api/v1/courses/course-1/enrollments', {
          email: 'student@example.com',
          sendEmail: true
        })
        .reply(200, {
          success: true,
          data: {
            status: 'enrolled',
            memberId: 'member-1',
            inviteId: null,
            email: 'student@example.com'
          }
        });

      const perform = (App.creates.enroll_student.operation as any).perform;
      const result = await appTester(perform, {
        inputData: { courseId: 'course-1', email: 'student@example.com', sendEmail: true }
      });

      expect(result).toEqual({
        status: 'enrolled',
        memberId: 'member-1',
        inviteId: null,
        email: 'student@example.com'
      });
      expect(scope.isDone()).toBe(true);
    });

    it('retries once on 409 CONFLICT', async () => {
      const scope = nock(API_ORIGIN)
        .post('/public-api/v1/courses/course-1/enrollments', {
          email: 'student@example.com',
          sendEmail: true
        })
        .reply(409, { code: 'CONFLICT' })
        .post('/public-api/v1/courses/course-1/enrollments', {
          email: 'student@example.com',
          sendEmail: true
        })
        .reply(200, {
          success: true,
          data: {
            status: 'already_enrolled',
            memberId: 'member-1',
            inviteId: null,
            email: 'student@example.com'
          }
        });

      const perform = (App.creates.enroll_student.operation as any).perform;
      const result = await appTester(perform, {
        inputData: { courseId: 'course-1', email: 'student@example.com', sendEmail: true }
      });

      expect(result).toEqual({
        status: 'already_enrolled',
        memberId: 'member-1',
        inviteId: null,
        email: 'student@example.com'
      });
      expect(scope.isDone()).toBe(true);
    });

    it('uses the shared error handler for a validation failure', async () => {
      nock(API_ORIGIN)
        .post('/public-api/v1/courses/course-1/enrollments')
        .reply(400, { success: false, error: 'Invalid email address', code: 'VALIDATION_ERROR', field: 'email' });

      const perform = (App.creates.enroll_student.operation as any).perform;
      await expect(
        appTester(perform, {
          inputData: { courseId: 'course-1', email: 'student@example.com', sendEmail: true }
        })
      ).rejects.toThrow('email: Invalid email address');
    });
  });

  describe('send_course_invite', () => {
    it('returns the bulk invite result when every email is queued', async () => {
      const scope = nock(API_ORIGIN)
        .post('/public-api/v1/courses/course-1/invites')
        .reply(201, {
          success: true,
          data: {
            mode: 'bulk',
            invites: [],
            inviteLink: null,
            duplicatesSkipped: [],
            delivery: { requested: 1, sent: 1, failed: 0, failures: [] }
          }
        });

      const perform = (App.creates.send_course_invite.operation as any).perform;
      const result = await appTester(perform, {
        inputData: { courseId: 'course-1', emails: ['student@example.com'] }
      });

      expect((result as any).delivery).toEqual({ requested: 1, sent: 1, failed: 0, failures: [] });
      expect(scope.isDone()).toBe(true);
    });

    it('fails the action when an invitation email cannot be queued', async () => {
      nock(API_ORIGIN)
        .post('/public-api/v1/courses/course-1/invites')
        .reply(201, {
          success: true,
          data: {
            mode: 'bulk',
            invites: [],
            inviteLink: null,
            duplicatesSkipped: [],
            delivery: {
              requested: 1,
              sent: 0,
              failed: 1,
              failures: [{ email: 'student@example.com', error: 'smtp down' }]
            }
          }
        });

      const perform = (App.creates.send_course_invite.operation as any).perform;
      await expect(
        appTester(perform, {
          inputData: { courseId: 'course-1', emails: ['student@example.com'] }
        })
      ).rejects.toThrow('could not email 1 invite');
    });

    it('fails the action when a recipient is skipped', async () => {
      nock(API_ORIGIN)
        .post('/public-api/v1/courses/course-1/invites')
        .reply(201, {
          success: true,
          data: {
            mode: 'bulk',
            invites: [],
            inviteLink: null,
            recipients: [
              {
                email: 'student@example.com',
                status: 'over_seat_limit',
                inviteId: null,
                inviteKind: null,
                inviteLink: null
              }
            ],
            duplicatesSkipped: [],
            delivery: { requested: 1, sent: 0, failed: 0, failures: [] }
          }
        });

      const perform = (App.creates.send_course_invite.operation as any).perform;
      await expect(
        appTester(perform, {
          inputData: { courseId: 'course-1', emails: ['student@example.com'] }
        })
      ).rejects.toThrow('student@example.com: over_seat_limit');
    });

    it('skips admins and tutors and invites everyone else', async () => {
      nock(API_ORIGIN)
        .post('/public-api/v1/courses/course-1/invites')
        .reply(201, {
          success: true,
          data: {
            mode: 'bulk',
            invites: [],
            inviteLink: null,
            recipients: [
              {
                email: 'organizer@example.com',
                status: 'is_staff',
                inviteId: null,
                inviteKind: null,
                inviteLink: null
              },
              {
                email: 'student@example.com',
                status: 'invited',
                inviteId: 'invite-1',
                inviteKind: 'organization',
                inviteLink: 'https://acme.myclassroomio.com/invite/token'
              }
            ],
            duplicatesSkipped: [],
            delivery: { requested: 1, sent: 1, failed: 0, failures: [] }
          }
        });

      const perform = (App.creates.send_course_invite.operation as any).perform;
      const result = await appTester(perform, {
        inputData: { courseId: 'course-1', emails: ['organizer@example.com', 'student@example.com'] }
      });

      expect((result as any).recipients).toEqual([
        expect.objectContaining({ email: 'organizer@example.com', status: 'is_staff' }),
        expect.objectContaining({ email: 'student@example.com', status: 'invited' })
      ]);
    });
  });

  describe('update_student', () => {
    it('sends name for joined members (with profileId)', async () => {
      nock(API_ORIGIN)
        .get('/public-api/v1/audience')
        .query({ email: 'joined@example.com' })
        .reply(200, {
          data: [{ id: 101, profileId: 'prof-1', name: 'Old Name', email: 'joined@example.com' }]
        });

      const updateScope = nock(API_ORIGIN)
        .put('/public-api/v1/audience/101', { name: 'New Name' })
        .reply(200, {
          data: { id: 101, name: 'New Name', email: 'joined@example.com' }
        });

      const perform = (App.creates.update_student.operation as any).perform;
      const result = await appTester(perform, {
        inputData: { email: 'joined@example.com', name: 'New Name' }
      });

      expect(result).toEqual({ id: 101, name: 'New Name', email: 'joined@example.com' });
      expect(updateScope.isDone()).toBe(true);
    });

    it('sends email for pending invites (without profileId)', async () => {
      nock(API_ORIGIN)
        .get('/public-api/v1/audience')
        .query({ email: 'pending@example.com' })
        .reply(200, {
          data: [{ id: 102, profileId: null, name: '', email: 'pending@example.com' }]
        });

      const updateScope = nock(API_ORIGIN)
        .put('/public-api/v1/audience/102', { email: 'updated@example.com' })
        .reply(200, {
          data: { id: 102, email: 'updated@example.com' }
        });

      const perform = (App.creates.update_student.operation as any).perform;
      const result = await appTester(perform, {
        inputData: { email: 'pending@example.com', newEmail: 'updated@example.com' }
      });

      expect(result).toEqual({ id: 102, email: 'updated@example.com' });
      expect(updateScope.isDone()).toBe(true);
    });

    it('errors when the matching field is empty for joined members', async () => {
      nock(API_ORIGIN)
        .get('/public-api/v1/audience')
        .query({ email: 'joined@example.com' })
        .reply(200, {
          data: [{ id: 101, profileId: 'prof-1', name: 'Old Name', email: 'joined@example.com' }]
        });

      const perform = (App.creates.update_student.operation as any).perform;
      await expect(
        appTester(perform, {
          inputData: { email: 'joined@example.com' }
        })
      ).rejects.toThrow('This student has joined, so only their name can be changed');
    });

    it('errors when the matching field is empty for pending members', async () => {
      nock(API_ORIGIN)
        .get('/public-api/v1/audience')
        .query({ email: 'pending@example.com' })
        .reply(200, {
          data: [{ id: 102, profileId: null, name: '', email: 'pending@example.com' }]
        });

      const perform = (App.creates.update_student.operation as any).perform;
      await expect(
        appTester(perform, {
          inputData: { email: 'pending@example.com' }
        })
      ).rejects.toThrow("This student hasn't joined yet, so only the invite email can be changed");
    });
  });

  describe('audience lookups', () => {
    it('throws NotFound when student is not in organization', async () => {
      nock(API_ORIGIN).get('/public-api/v1/audience').query({ email: 'missing@example.com' }).reply(200, { data: [] });

      const perform = (App.creates.remove_student.operation as any).perform;
      await expect(
        appTester(perform, {
          inputData: { email: 'missing@example.com' }
        })
      ).rejects.toThrow('No student in your organization has the email missing@example.com');
    });

    it('does nothing when the email has no enrollment or invite in the course', async () => {
      nock(API_ORIGIN)
        .get('/public-api/v1/courses/course-1/members')
        .query({ email: 'notenrolled@example.com' })
        .reply(200, { data: [] });

      const perform = (App.creates.remove_course_member.operation as any).perform;
      const result = await appTester(perform, {
        inputData: { courseId: 'course-1', email: 'notenrolled@example.com' }
      });

      expect(result).toMatchObject({
        outcome: 'not_enrolled',
        id: null,
        email: 'notenrolled@example.com',
        inviteId: null
      });
    });

    it('removes a joined student', async () => {
      const api = nock(API_ORIGIN)
        .get('/public-api/v1/courses/course-1/members')
        .query({ email: 'joined@example.com' })
        .reply(200, { data: [{ id: 'member-1', roleId: 3, membership: 'joined', invitation: null }] })
        .delete('/public-api/v1/courses/course-1/members/member-1')
        .reply(200, { data: { id: 'member-1', roleId: 3, email: 'joined@example.com' } });

      const perform = (App.creates.remove_course_member.operation as any).perform;
      const result = await appTester(perform, { inputData: { courseId: 'course-1', email: 'joined@example.com' } });

      expect(result).toMatchObject({ outcome: 'removed', id: 'member-1', inviteId: null });
      expect(api.isDone()).toBe(true);
    });

    it('takes this course off a pending organization invite', async () => {
      const api = nock(API_ORIGIN)
        .get('/public-api/v1/courses/course-1/members')
        .query({ email: 'pending@example.com' })
        .reply(200, {
          data: [
            {
              id: 'invited:org_invite:pending@example.com',
              roleId: 3,
              membership: 'invited',
              invitation: {
                kind: 'org_invite',
                orgInviteId: 'org-invite-1',
                courseInviteId: null,
                groupMemberId: null,
                courseIds: ['course-1', 'course-2']
              }
            }
          ]
        })
        .post('/public-api/v1/courses/course-1/invites/org-invite-1/revoke')
        .reply(200, { data: { id: 'org-invite-1', status: 'ACTIVE', isRevoked: false } });

      const perform = (App.creates.remove_course_member.operation as any).perform;
      const result = await appTester(perform, { inputData: { courseId: 'course-1', email: 'pending@example.com' } });

      expect(result).toMatchObject({ outcome: 'invite_revoked', id: null, inviteId: 'org-invite-1' });
      expect(api.isDone()).toBe(true);
    });

    it('revokes a single-person course invite', async () => {
      const api = nock(API_ORIGIN)
        .get('/public-api/v1/courses/course-1/members')
        .query({ email: 'pending@example.com' })
        .reply(200, {
          data: [
            {
              id: 'invited:course_invite:pending@example.com',
              roleId: 3,
              membership: 'invited',
              invitation: {
                kind: 'course_invite',
                orgInviteId: null,
                courseInviteId: 'course-invite-1',
                groupMemberId: null,
                courseIds: ['course-1']
              }
            }
          ]
        })
        .post('/public-api/v1/courses/course-1/invites/course-invite-1/revoke')
        .reply(200, { data: { id: 'course-invite-1', status: 'REVOKED', isRevoked: true } });

      const perform = (App.creates.remove_course_member.operation as any).perform;
      const result = await appTester(perform, { inputData: { courseId: 'course-1', email: 'pending@example.com' } });

      expect(result).toMatchObject({ outcome: 'invite_revoked', inviteId: 'course-invite-1' });
      expect(api.isDone()).toBe(true);
    });

    it('removes a member who was added by email and never signed up', async () => {
      const api = nock(API_ORIGIN)
        .get('/public-api/v1/courses/course-1/members')
        .query({ email: 'pending@example.com' })
        .reply(200, {
          data: [
            {
              id: 'invited:email_only_member:pending@example.com',
              roleId: 3,
              membership: 'invited',
              invitation: {
                kind: 'email_only_member',
                orgInviteId: null,
                courseInviteId: null,
                groupMemberId: 'member-7',
                courseIds: []
              }
            }
          ]
        })
        .delete('/public-api/v1/courses/course-1/members/member-7')
        .reply(200, { data: { id: 'member-7' } });

      const perform = (App.creates.remove_course_member.operation as any).perform;
      const result = await appTester(perform, { inputData: { courseId: 'course-1', email: 'pending@example.com' } });

      expect(result).toMatchObject({ outcome: 'invite_revoked', inviteId: 'member-7' });
      expect(api.isDone()).toBe(true);
    });

    it('explains an invite that reaches the course only through a cohort', async () => {
      nock(API_ORIGIN)
        .get('/public-api/v1/courses/course-1/members')
        .query({ email: 'cohort@example.com' })
        .reply(200, {
          data: [
            {
              id: 'invited:org_invite:cohort@example.com',
              roleId: 3,
              membership: 'invited',
              invitation: {
                kind: 'org_invite',
                orgInviteId: 'org-invite-2',
                courseInviteId: null,
                groupMemberId: null,
                courseIds: []
              }
            }
          ]
        });

      const perform = (App.creates.remove_course_member.operation as any).perform;
      await expect(
        appTester(perform, { inputData: { courseId: 'course-1', email: 'cohort@example.com' } })
      ).rejects.toThrow('cohort@example.com was invited to this course through a cohort');
    });

    it('tells a progress action that an invited student has not joined yet', async () => {
      nock(API_ORIGIN)
        .get('/public-api/v1/courses/course-1/members')
        .query({ email: 'pending@example.com' })
        .reply(200, { data: [{ id: 'invited:org_invite:pending@example.com', roleId: 3, membership: 'invited' }] });

      const perform = (App.creates.reset_course_progress.operation as any).perform;
      await expect(
        appTester(perform, { inputData: { courseId: 'course-1', email: 'pending@example.com' } })
      ).rejects.toThrow("pending@example.com was invited to this course but hasn't joined it yet");
    });

    it('refuses to change a course member who is staff', async () => {
      nock(API_ORIGIN)
        .get('/public-api/v1/courses/course-1/members')
        .query({ email: 'tutor@example.com' })
        .reply(200, { data: [{ id: 'member-1', roleId: 2 }] });

      const perform = (App.creates.remove_course_member.operation as any).perform;
      await expect(
        appTester(perform, {
          inputData: { courseId: 'course-1', email: 'tutor@example.com' }
        })
      ).rejects.toThrow('tutor@example.com is an admin or tutor in this course. This action only changes students.');
    });
  });

  describe('add_cohort_member', () => {
    it('turns an all-error response into an error', async () => {
      nock(API_ORIGIN)
        .post('/public-api/v1/cohorts/cohort-1/members')
        .reply(200, {
          data: {
            added: [],
            errors: [{ message: 'Student is already a member of this cohort' }]
          }
        });

      const perform = (App.creates.add_cohort_member.operation as any).perform;
      await expect(
        appTester(perform, {
          inputData: { cohortId: 'cohort-1', email: 'student@example.com' }
        })
      ).rejects.toThrow('Student is already a member of this cohort');
    });

    it('returns result when members are added', async () => {
      nock(API_ORIGIN)
        .post('/public-api/v1/cohorts/cohort-1/members')
        .reply(200, {
          data: {
            added: [{ id: 'cohort-mem-1', email: 'student@example.com' }],
            errors: []
          }
        });

      const perform = (App.creates.add_cohort_member.operation as any).perform;
      const result = await appTester(perform, {
        inputData: { cohortId: 'cohort-1', email: 'student@example.com' }
      });

      expect(result).toEqual({
        added: [{ id: 'cohort-mem-1', email: 'student@example.com' }],
        errors: []
      });
    });
  });

  describe('post_cohort_announcement', () => {
    it('keeps the line breaks of a plain-text message and leaves HTML as it is', async () => {
      const scope = nock(API_ORIGIN)
        .post('/public-api/v1/cohorts/cohort-1/newsfeed', {
          content: '<p>Class moved<br>Now at 5pm</p><p>See you there</p>',
          isPinned: false
        })
        .reply(201, { success: true, data: { id: 'post-1' } })
        .post('/public-api/v1/cohorts/cohort-1/newsfeed', { content: '<p>Already HTML</p>', isPinned: true })
        .reply(201, { success: true, data: { id: 'post-2' } });

      await appTester((App.creates.post_cohort_announcement.operation as any).perform, {
        inputData: { cohortId: 'cohort-1', content: 'Class moved\nNow at 5pm\n\nSee you there' }
      });
      await appTester((App.creates.post_cohort_announcement.operation as any).perform, {
        inputData: { cohortId: 'cohort-1', content: '<p>Already HTML</p>', isPinned: true }
      });

      expect(scope.isDone()).toBe(true);
    });
  });

  describe('add_student', () => {
    it('returns the created student record, not the import summary', async () => {
      nock(API_ORIGIN)
        .post('/public-api/v1/audience', { email: 'student@example.com', sendEmail: true })
        .reply(200, {
          data: {
            imported: 1,
            enrolled: 0,
            emailsSent: 1,
            emailsFailed: 0,
            rows: [{ email: 'student@example.com', status: 'ready' }],
            assigned: 0,
            alreadyEnrolledInCourses: 0,
            alreadyEnrolledInCohorts: 0,
            pendingInvitesRenewed: 0,
            truncated: 0
          }
        });
      nock(API_ORIGIN)
        .get('/public-api/v1/audience')
        .query({ email: 'student@example.com' })
        .reply(200, {
          data: [{ id: 1042, profileId: null, name: 'Alex Johnson', email: 'student@example.com' }]
        });

      const perform = (App.creates.add_student.operation as any).perform;
      const result = await appTester(perform, {
        inputData: { email: 'Student@Example.com' }
      });

      expect(result).toEqual({
        id: 1042,
        profileId: null,
        name: 'Alex Johnson',
        email: 'student@example.com'
      });
    });

    it('rejects when the audience import skips the email', async () => {
      nock(API_ORIGIN)
        .post('/public-api/v1/audience')
        .reply(200, {
          data: { rows: [{ email: 'student@example.com', status: 'is_staff' }] }
        });

      const perform = (App.creates.add_student.operation as any).perform;

      await expect(
        appTester(perform, {
          inputData: { email: 'student@example.com' }
        })
      ).rejects.toThrow('belongs to an admin or tutor');
    });

    it('rejects when no student record comes back after the import', async () => {
      nock(API_ORIGIN)
        .post('/public-api/v1/audience')
        .reply(200, {
          data: { rows: [{ email: 'student@example.com', status: 'ready' }] }
        });
      nock(API_ORIGIN).get('/public-api/v1/audience').query({ email: 'student@example.com' }).reply(200, { data: [] });

      const perform = (App.creates.add_student.operation as any).perform;

      await expect(
        appTester(perform, {
          inputData: { email: 'student@example.com' }
        })
      ).rejects.toThrow('did not return a student record');
    });

    it('rejects when the invitation email cannot be queued', async () => {
      nock(API_ORIGIN)
        .post('/public-api/v1/audience')
        .reply(200, {
          data: {
            imported: 1,
            enrolled: 0,
            emailsSent: 0,
            emailsFailed: 1,
            rows: [{ email: 'student@example.com', status: 'ready' }]
          }
        });

      const perform = (App.creates.add_student.operation as any).perform;

      await expect(
        appTester(perform, {
          inputData: { email: 'student@example.com' }
        })
      ).rejects.toThrow('could not send the invitation email');
    });
  });
});
