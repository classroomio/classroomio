import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Context, Next } from 'hono';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { createOrganization, createOrganizationMember } from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';
import { courseRouter } from '@api/routes/course/course';
import { communityRouter } from '@api/routes/community/community';
import { Hono } from '@api/utils/hono';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type TFixtureCourse = {
  organizationId: string;
  groupId: string;
  courseId: string;
  sectionId: string;
  lessonId: string;
  exerciseId: string;
};

function appAs(profileId: string, orgRoles: Record<string, number> = {}) {
  const setSession = async (c: Context, next: Next) => {
    c.set('user', { id: profileId });
    c.set('session', { id: 'session' });
    c.set('orgRoles', orgRoles);
    await next();
  };

  return new Hono().use(setSession).route('/course', courseRouter).route('/community', communityRouter);
}

function sendJson(app: ReturnType<typeof appAs>, method: string, path: string, body?: unknown, orgId?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (orgId) {
    headers['cio-org-id'] = orgId;
  }

  return app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

describe.skipIf(!shouldRun)('course sub-resources are bound to the course and role in the URL (database)', () => {
  const suffix = `${Date.now()}`;
  const profileIds: string[] = [];
  const organizationIds: string[] = [];
  const groupIds: string[] = [];
  const courseIds: string[] = [];

  let attacker: TFixtureCourse;
  let victim: TFixtureCourse;
  let tutorId = '';
  let studentId = '';
  let classmateId = '';
  let programStudentId = '';
  let classmateMemberId = '';
  let victimStudentMemberId = '';
  let classmateCommentId = 0;
  let victimCommentId = 0;
  let attackerQuestionId = 0;
  let victimQuestionId = 0;

  const createProfile = async (label: string) => {
    const email = `${label}-${suffix}@content-scope.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${suffix}`, email });
    profileIds.push(userRow.id);

    return userRow.id;
  };

  const addOrgMember = (organizationId: string, profileId: string, roleId: number) =>
    createOrganizationMember({ organizationId, profileId, roleId, verified: true, status: 'ACTIVE' });

  const addCourseMember = async (groupId: string, profileId: string, roleId: number) => {
    const [member] = await db.insert(schema.groupmember).values({ groupId, profileId, roleId }).returning();

    return member.id;
  };

  const createCourse = async (label: string): Promise<TFixtureCourse> => {
    const organization = await createOrganization({ name: `content-scope-${label}-${suffix}` });
    organizationIds.push(organization.id);
    const [group] = await db
      .insert(schema.group)
      .values({ name: `content-scope-${label}-${suffix}`, organizationId: organization.id })
      .returning();
    groupIds.push(group.id);
    const [course] = await db
      .insert(schema.course)
      .values({ title: `${label} course`, description: 'Content scope fixture', groupId: group.id, isPublished: true })
      .returning();
    courseIds.push(course.id);
    const [section] = await db
      .insert(schema.courseSection)
      .values({ title: `${label} section`, courseId: course.id, order: 1 })
      .returning();
    const [lesson] = await db
      .insert(schema.lesson)
      .values({
        title: `${label} lesson`,
        courseId: course.id,
        sectionId: section.id,
        order: 1,
        slug: `${label}-lesson-${suffix}`
      })
      .returning();
    const [exercise] = await db
      .insert(schema.exercise)
      .values({
        title: `${label} exercise`,
        courseId: course.id,
        sectionId: section.id,
        order: 2,
        slug: `${label}-exercise-${suffix}`
      })
      .returning();

    return {
      organizationId: organization.id,
      groupId: group.id,
      courseId: course.id,
      sectionId: section.id,
      lessonId: lesson.id,
      exerciseId: exercise.id
    };
  };

  const createComment = async (lessonId: string, groupmemberId: string) => {
    const [comment] = await db
      .insert(schema.lessonComment)
      .values({ lessonId, groupmemberId, comment: 'original' })
      .returning();

    return comment.id;
  };

  const enrollThroughProgram = async (fixture: TFixtureCourse, profileId: string) => {
    const [program] = await db
      .insert(schema.program)
      .values({ organizationId: fixture.organizationId, name: `content-scope-program-${suffix}` })
      .returning();
    await db.insert(schema.programCourse).values({ programId: program.id, courseId: fixture.courseId });
    await db.insert(schema.programMember).values({ programId: program.id, profileId, roleId: ROLE.STUDENT });
  };

  const questionSlug = (label: string) => `${label}-question-${suffix}`;

  const createQuestionWithAnswer = async (fixture: TFixtureCourse, label: string, authorProfileId: string) => {
    const [question] = await db
      .insert(schema.communityQuestion)
      .values({
        title: 'Question',
        body: 'Body',
        organizationId: fixture.organizationId,
        courseId: fixture.courseId,
        authorProfileId,
        votes: 0,
        slug: questionSlug(label)
      })
      .returning();
    await db.insert(schema.communityAnswer).values({ questionId: question.id, body: 'Answer', authorProfileId });

    return question.id;
  };

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();

    attacker = await createCourse('attacker');
    victim = await createCourse('victim');

    tutorId = await createProfile('tutor');
    studentId = await createProfile('student');
    classmateId = await createProfile('classmate');
    programStudentId = await createProfile('program-student');
    const victimStudentId = await createProfile('victim-student');

    await addOrgMember(attacker.organizationId, tutorId, ROLE.TUTOR);
    await addOrgMember(attacker.organizationId, studentId, ROLE.STUDENT);
    await addOrgMember(attacker.organizationId, classmateId, ROLE.STUDENT);
    await addOrgMember(attacker.organizationId, programStudentId, ROLE.STUDENT);
    await enrollThroughProgram(attacker, programStudentId);
    await addOrgMember(victim.organizationId, victimStudentId, ROLE.STUDENT);

    await addCourseMember(attacker.groupId, tutorId, ROLE.TUTOR);
    await addCourseMember(attacker.groupId, studentId, ROLE.STUDENT);
    classmateMemberId = await addCourseMember(attacker.groupId, classmateId, ROLE.STUDENT);
    victimStudentMemberId = await addCourseMember(victim.groupId, victimStudentId, ROLE.STUDENT);

    classmateCommentId = await createComment(attacker.lessonId, classmateMemberId);
    victimCommentId = await createComment(victim.lessonId, victimStudentMemberId);

    attackerQuestionId = await createQuestionWithAnswer(attacker, 'attacker', classmateId);
    victimQuestionId = await createQuestionWithAnswer(victim, 'victim', victimStudentId);
  });

  afterAll(async () => {
    if (organizationIds.length > 0) {
      const questions = await db
        .select({ id: schema.communityQuestion.id })
        .from(schema.communityQuestion)
        .where(inArray(schema.communityQuestion.organizationId, organizationIds));
      const questionIds = questions.map((question) => question.id);
      if (questionIds.length > 0) {
        await db.delete(schema.communityAnswer).where(inArray(schema.communityAnswer.questionId, questionIds));
        await db.delete(schema.communityQuestion).where(inArray(schema.communityQuestion.id, questionIds));
      }
    }
    if (organizationIds.length > 0) {
      const programs = await db
        .select({ id: schema.program.id })
        .from(schema.program)
        .where(inArray(schema.program.organizationId, organizationIds));
      const programIds = programs.map((program) => program.id);
      if (programIds.length > 0) {
        await db.delete(schema.programMember).where(inArray(schema.programMember.programId, programIds));
        await db.delete(schema.programCourse).where(inArray(schema.programCourse.programId, programIds));
        await db.delete(schema.program).where(inArray(schema.program.id, programIds));
      }
    }
    if (courseIds.length > 0) {
      await db.delete(schema.groupAttendance).where(inArray(schema.groupAttendance.courseId, courseIds));
      await db.delete(schema.exercise).where(inArray(schema.exercise.courseId, courseIds));
      await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
      await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courseIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    }
    if (groupIds.length > 0) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    if (organizationIds.length > 0) {
      await db
        .delete(schema.organizationmember)
        .where(inArray(schema.organizationmember.organizationId, organizationIds));
      await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
    }
    if (profileIds.length > 0) {
      await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
      await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
    }
  });

  it('refuses course authoring writes from a student of the course', async () => {
    const app = appAs(studentId);
    const course = `/course/${attacker.courseId}`;
    const requests: Array<[string, string, unknown?]> = [
      ['PUT', `${course}/section/${attacker.sectionId}`, { title: 'Renamed' }],
      ['DELETE', `${course}/section/${attacker.sectionId}`],
      ['POST', `${course}/section/reorder`, { sections: [{ id: attacker.sectionId, order: 1 }] }],
      ['POST', `${course}/exercise`, { title: 'New', order: 3, courseId: attacker.courseId }],
      ['PUT', `${course}/exercise/${attacker.exerciseId}`, { passThreshold: 0 }],
      ['DELETE', `${course}/exercise/${attacker.exerciseId}`],
      ['PUT', `${course}/lesson/${attacker.lessonId}`, { title: 'Renamed' }],
      ['DELETE', `${course}/lesson/${attacker.lessonId}`],
      ['POST', `${course}/lesson/${attacker.lessonId}/language`, { locale: 'en', content: 'Rewritten' }],
      ['PUT', `${course}/lesson/${attacker.lessonId}/language/en`, { content: 'Rewritten' }],
      [
        'POST',
        `${course}/attendance`,
        { courseId: attacker.courseId, lessonId: attacker.lessonId, studentId: classmateMemberId, isPresent: true }
      ]
    ];

    for (const [method, path, body] of requests) {
      const response = await sendJson(app, method, path, body);
      expect({ method, path, status: response.status }).toEqual({ method, path, status: 403 });
    }

    const [section] = await db
      .select()
      .from(schema.courseSection)
      .where(eq(schema.courseSection.id, attacker.sectionId));
    expect(section.title).toBe('attacker section');
  });

  it('refuses edits and deletes of another member’s lesson comment', async () => {
    const app = appAs(studentId);
    const path = `/course/${attacker.courseId}/lesson/comment/${classmateCommentId}`;

    expect((await sendJson(app, 'PUT', path, { comment: 'hijacked' })).status).toBe(403);
    expect((await sendJson(app, 'DELETE', path)).status).toBe(403);
  });

  it('keeps a course team member inside their own course', async () => {
    const app = appAs(tutorId);
    const course = `/course/${attacker.courseId}`;
    const requests: Array<[string, string, unknown?]> = [
      ['PUT', `${course}/section/${victim.sectionId}`, { title: 'Hijacked' }],
      ['DELETE', `${course}/section/${victim.sectionId}`],
      ['POST', `${course}/section/reorder`, { sections: [{ id: victim.sectionId, order: 1 }] }],
      ['PUT', `${course}/exercise/${victim.exerciseId}`, { title: 'Hijacked' }],
      ['DELETE', `${course}/exercise/${victim.exerciseId}`],
      [
        'POST',
        `${course}/exercise`,
        { title: 'Planted', order: 3, courseId: victim.courseId, sectionId: victim.sectionId }
      ],
      ['PUT', `${course}/lesson/${victim.lessonId}`, { title: 'Hijacked' }],
      ['DELETE', `${course}/lesson/${victim.lessonId}`],
      ['POST', `${course}/lesson/${victim.lessonId}/language`, { locale: 'en', content: 'Hijacked' }],
      ['PUT', `${course}/lesson/comment/${victimCommentId}`, { comment: 'Hijacked' }],
      ['DELETE', `${course}/lesson/comment/${victimCommentId}`],
      [
        'POST',
        `${course}/attendance`,
        { courseId: victim.courseId, lessonId: victim.lessonId, studentId: victimStudentMemberId, isPresent: true }
      ],
      [
        'POST',
        `${course}/attendance`,
        { courseId: attacker.courseId, lessonId: attacker.lessonId, studentId: victimStudentMemberId, isPresent: true }
      ]
    ];

    for (const [method, path, body] of requests) {
      const response = await sendJson(app, method, path, body);
      expect({ method, path, status: response.status }).toEqual({ method, path, status: 404 });
    }

    const [section] = await db.select().from(schema.courseSection).where(eq(schema.courseSection.id, victim.sectionId));
    const [exercise] = await db.select().from(schema.exercise).where(eq(schema.exercise.id, victim.exerciseId));
    const [comment] = await db.select().from(schema.lessonComment).where(eq(schema.lessonComment.id, victimCommentId));
    const victimAttendance = await db
      .select()
      .from(schema.groupAttendance)
      .where(eq(schema.groupAttendance.studentId, victimStudentMemberId));

    expect(section).toMatchObject({ title: 'victim section', order: 1 });
    expect(exercise.title).toBe('victim exercise');
    expect(comment.comment).toBe('original');
    expect(victimAttendance).toHaveLength(0);
  });

  it('still lets the course team and comment authors work in their own course', async () => {
    const tutorApp = appAs(tutorId);
    const course = `/course/${attacker.courseId}`;

    const rename = await sendJson(tutorApp, 'PUT', `${course}/section/${attacker.sectionId}`, { title: 'Week 1' });
    expect(rename.status).toBe(200);

    const reorder = await sendJson(tutorApp, 'POST', `${course}/section/reorder`, {
      sections: [{ id: attacker.sectionId, order: 1 }]
    });
    expect(reorder.status).toBe(200);

    const attendance = await sendJson(tutorApp, 'POST', `${course}/attendance`, {
      courseId: victim.courseId,
      lessonId: attacker.lessonId,
      studentId: classmateMemberId,
      isPresent: true
    });
    expect(attendance.status).toBe(201);
    expect((await attendance.json()).data.courseId).toBe(attacker.courseId);

    const authorEdit = await sendJson(appAs(classmateId), 'PUT', `${course}/lesson/comment/${classmateCommentId}`, {
      comment: 'edited by author'
    });
    expect(authorEdit.status).toBe(200);

    const teamDelete = await sendJson(tutorApp, 'DELETE', `${course}/lesson/comment/${classmateCommentId}`);
    expect(teamDelete.status).toBe(200);
  });

  it('keeps community questions, answers and votes inside the caller’s organization and courses', async () => {
    const app = appAs(studentId, { [attacker.organizationId]: ROLE.STUDENT });
    const orgId = attacker.organizationId;
    const countAnswers = async (questionId: number) =>
      (await db.select().from(schema.communityAnswer).where(eq(schema.communityAnswer.questionId, questionId))).length;

    const crossOrgRead = await sendJson(app, 'GET', `/community/${questionSlug('victim')}`, undefined, orgId);
    const crossOrgAnswer = await sendJson(app, 'POST', `/community/${victimQuestionId}/comment`, { body: 'Hi' }, orgId);
    const crossOrgUpvote = await sendJson(
      app,
      'POST',
      `/community/${victimQuestionId}/upvote`,
      { isQuestion: true },
      orgId
    );
    const crossOrgQuestion = await sendJson(
      app,
      'POST',
      '/community',
      { title: 'Planted', body: 'Body', courseId: victim.courseId, slug: `planted-${suffix}` },
      orgId
    );

    expect([crossOrgRead.status, crossOrgAnswer.status, crossOrgUpvote.status, crossOrgQuestion.status]).toEqual([
      404, 404, 404, 404
    ]);
    expect(await countAnswers(victimQuestionId)).toBe(1);
    const [victimQuestion] = await db
      .select()
      .from(schema.communityQuestion)
      .where(eq(schema.communityQuestion.id, victimQuestionId));
    expect(victimQuestion.votes).toBe(0);

    const ownRead = await sendJson(app, 'GET', `/community/${questionSlug('attacker')}`, undefined, orgId);
    expect(ownRead.status).toBe(200);

    const ownAnswer = await sendJson(
      app,
      'POST',
      `/community/${attackerQuestionId}/comment`,
      { body: 'Answer', authorProfileId: classmateId },
      orgId
    );
    expect(ownAnswer.status).toBe(201);
    expect((await ownAnswer.json()).data.authorId).toBe(studentId);

    const ownQuestion = await sendJson(
      app,
      'POST',
      '/community',
      {
        title: 'Mine',
        body: 'Body',
        courseId: attacker.courseId,
        slug: `mine-${suffix}`,
        organizationId: victim.organizationId,
        authorProfileId: classmateId
      },
      orgId
    );
    expect(ownQuestion.status).toBe(201);
    const [storedQuestion] = await db
      .select()
      .from(schema.communityQuestion)
      .where(eq(schema.communityQuestion.slug, `mine-${suffix}`));
    expect(storedQuestion).toMatchObject({ organizationId: orgId, authorProfileId: studentId });

    const moveAcrossOrgs = await sendJson(
      appAs(classmateId, { [orgId]: ROLE.STUDENT }),
      'PUT',
      `/community/${attackerQuestionId}`,
      { title: 'Moved', body: 'Body', courseId: victim.courseId },
      orgId
    );
    expect(moveAcrossOrgs.status).toBe(404);
  });

  it('hides community threads in a course of the same organization that the caller is not in', async () => {
    const orgId = attacker.organizationId;
    const [group] = await db
      .insert(schema.group)
      .values({ name: `content-scope-sibling-${suffix}`, organizationId: orgId })
      .returning();
    groupIds.push(group.id);
    const [siblingCourse] = await db
      .insert(schema.course)
      .values({ title: 'Sibling course', description: 'Content scope fixture', groupId: group.id })
      .returning();
    courseIds.push(siblingCourse.id);
    const [siblingQuestion] = await db
      .insert(schema.communityQuestion)
      .values({
        title: 'Sibling question',
        body: 'Body',
        organizationId: orgId,
        courseId: siblingCourse.id,
        authorProfileId: classmateId,
        votes: 0,
        slug: questionSlug('sibling')
      })
      .returning();

    const app = appAs(studentId, { [orgId]: ROLE.STUDENT });
    const read = await sendJson(app, 'GET', `/community/${questionSlug('sibling')}`, undefined, orgId);
    const answer = await sendJson(app, 'POST', `/community/${siblingQuestion.id}/comment`, { body: 'Hi' }, orgId);
    const upvote = await sendJson(app, 'POST', `/community/${siblingQuestion.id}/upvote`, { isQuestion: true }, orgId);
    const ask = await sendJson(
      app,
      'POST',
      '/community',
      { title: 'Planted', body: 'Body', courseId: siblingCourse.id, slug: `sibling-planted-${suffix}` },
      orgId
    );
    const move = await sendJson(
      appAs(classmateId, { [orgId]: ROLE.STUDENT }),
      'PUT',
      `/community/${attackerQuestionId}`,
      { title: 'Moved', body: 'Body', courseId: siblingCourse.id },
      orgId
    );

    expect([read.status, answer.status, upvote.status, ask.status, move.status]).toEqual([404, 404, 404, 404, 404]);
  });

  it('hides community threads of an unpublished course from its students but not from its tutor', async () => {
    const orgId = attacker.organizationId;
    const [group] = await db
      .insert(schema.group)
      .values({ name: `content-scope-draft-${suffix}`, organizationId: orgId })
      .returning();
    groupIds.push(group.id);
    const [draftCourse] = await db
      .insert(schema.course)
      .values({ title: 'Draft course', description: 'Content scope fixture', groupId: group.id, isPublished: false })
      .returning();
    courseIds.push(draftCourse.id);
    await addCourseMember(group.id, studentId, ROLE.STUDENT);
    await addCourseMember(group.id, tutorId, ROLE.TUTOR);
    const [draftQuestion] = await db
      .insert(schema.communityQuestion)
      .values({
        title: 'Draft question',
        body: 'Body',
        organizationId: orgId,
        courseId: draftCourse.id,
        authorProfileId: tutorId,
        votes: 0,
        slug: questionSlug('draft')
      })
      .returning();

    const studentApp = appAs(studentId, { [orgId]: ROLE.STUDENT });
    const read = await sendJson(studentApp, 'GET', `/community/${questionSlug('draft')}`, undefined, orgId);
    const answer = await sendJson(studentApp, 'POST', `/community/${draftQuestion.id}/comment`, { body: 'Hi' }, orgId);
    const ask = await sendJson(
      studentApp,
      'POST',
      '/community',
      { title: 'Early', body: 'Body', courseId: draftCourse.id, slug: `draft-early-${suffix}` },
      orgId
    );
    const tutorRead = await sendJson(
      appAs(tutorId, { [orgId]: ROLE.TUTOR }),
      'GET',
      `/community/${questionSlug('draft')}`,
      undefined,
      orgId
    );

    expect([read.status, answer.status, ask.status, tutorRead.status]).toEqual([404, 404, 404, 200]);

    const enrolledTutorId = await createProfile('enrolled-tutor');
    await addOrgMember(orgId, enrolledTutorId, ROLE.TUTOR);
    await addCourseMember(group.id, enrolledTutorId, ROLE.STUDENT);
    const listedSlugs = async (profileId: string) => {
      const response = await sendJson(
        appAs(profileId, { [orgId]: ROLE.TUTOR }),
        'GET',
        `/community?orgId=${orgId}`,
        undefined,
        orgId
      );
      const body = (await response.json()) as { data: { slug: string }[] };

      return body.data.map((question) => question.slug);
    };

    expect(await listedSlugs(tutorId)).toContain(questionSlug('draft'));
    expect(await listedSlugs(enrolledTutorId)).not.toContain(questionSlug('draft'));
  });

  it('opens community threads to a student who reaches the course through a program', async () => {
    const app = appAs(programStudentId, { [attacker.organizationId]: ROLE.STUDENT });
    const orgId = attacker.organizationId;

    const read = await sendJson(app, 'GET', `/community/${questionSlug('attacker')}`, undefined, orgId);
    const answer = await sendJson(
      app,
      'POST',
      `/community/${attackerQuestionId}/comment`,
      { body: 'Via program' },
      orgId
    );
    const crossOrgRead = await sendJson(app, 'GET', `/community/${questionSlug('victim')}`, undefined, orgId);

    expect([read.status, answer.status, crossOrgRead.status]).toEqual([200, 201, 404]);
  });

  it('only deletes community answers on a question of the organization the caller authorized', async () => {
    const app = appAs(tutorId, { [attacker.organizationId]: ROLE.TUTOR });

    const crossOrg = await sendJson(
      app,
      'DELETE',
      `/community/${victimQuestionId}/comments`,
      undefined,
      attacker.organizationId
    );
    expect(crossOrg.status).toBe(404);

    const victimAnswers = await db
      .select()
      .from(schema.communityAnswer)
      .where(eq(schema.communityAnswer.questionId, victimQuestionId));
    expect(victimAnswers).toHaveLength(1);

    const ownOrg = await sendJson(
      app,
      'DELETE',
      `/community/${attackerQuestionId}/comments`,
      undefined,
      attacker.organizationId
    );
    expect(ownOrg.status).toBe(200);

    const attackerAnswers = await db
      .select()
      .from(schema.communityAnswer)
      .where(eq(schema.communityAnswer.questionId, attackerQuestionId));
    expect(attackerAnswers).toHaveLength(0);
  });
});
