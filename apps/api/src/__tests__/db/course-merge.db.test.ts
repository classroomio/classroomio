import { randomUUID } from 'node:crypto';

import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { createCourseMerge, getCourseMerge } from '@cio/db/queries/course';
import { createOrganization } from '@cio/db/queries/organization';
import {
  buildCourseMergePlan,
  createCourseMergeRequest,
  claimCourseMergeRevert,
  previewCourseMergeRevert,
  revertCourseMerge,
  runCourseMerge,
  type TCourseMergeRecord
} from '@cio/core/services/course/merge';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('course merge run and undo (database)', () => {
  const suffix = `${Date.now()}`;
  let organizationId = '';
  let adminId = '';
  const ids = {
    primaryId: '',
    primaryGroupId: '',
    copyId: '',
    copyGroupId: '',
    cohortId: '',
    linkId: '',
    linkGroupId: '',
    primaryIntroId: '',
    primaryGainedId: '',
    primaryQuizId: '',
    primaryQuestionId: 0,
    primaryOptionId: 0,
    copyOptionId: 0,
    copyIntroId: '',
    copyBonusId: '',
    copyQuizId: '',
    copyQuestionId: 0,
    linkStudentMemberId: '',
    directStudentMemberId: '',
    linkStudentProfileId: '',
    submissionId: ''
  };

  async function createPerson(label: string): Promise<string> {
    const profileId = randomUUID();
    const email = `${label}-${profileId}@example.com`;
    await db.insert(schema.user).values({ id: profileId, name: label, email });
    await db
      .insert(schema.profile)
      .values({ id: profileId, fullname: label, username: `${label}-${profileId.slice(0, 8)}`, email });

    return profileId;
  }

  async function createCourse(label: string) {
    const [group] = await db
      .insert(schema.group)
      .values({ name: `${label}-${suffix}`, organizationId })
      .returning();
    const [course] = await db
      .insert(schema.course)
      .values({
        title: `Data Analysis ${label}`,
        description: 'Merge fixture',
        groupId: group!.id,
        slug: `merge-${label}-${suffix}`,
        isPublished: true
      })
      .returning();
    const [section] = await db
      .insert(schema.courseSection)
      .values({ courseId: course!.id, title: 'Week 1', order: 1 })
      .returning();

    return { courseId: course!.id, groupId: group!.id, sectionId: section!.id };
  }

  async function addQuiz(courseId: string, sectionId: string) {
    const [exercise] = await db
      .insert(schema.exercise)
      .values({ title: 'Quiz', slug: `quiz-${randomUUID().slice(0, 8)}`, order: 3, courseId, sectionId })
      .returning();
    const [question] = await db
      .insert(schema.question)
      .values({ exerciseId: exercise!.id, title: 'What is a mean?', questionTypeId: 1, points: 1, order: 1 })
      .returning();
    const options = await db
      .insert(schema.option)
      .values([
        { questionId: question!.id, label: 'The average', isCorrect: true },
        { questionId: question!.id, label: 'The middle value', isCorrect: false }
      ])
      .returning();

    return { exerciseId: exercise!.id, questionId: question!.id, optionIds: options.map((option) => option.id) };
  }

  beforeAll(async () => {
    const organization = await createOrganization({ name: `course-merge-${suffix}` });
    organizationId = organization.id;
    adminId = await createPerson('merge-admin');
    const linkStudentId = await createPerson('merge-link-student');
    const directStudentId = await createPerson('merge-direct-student');
    ids.linkStudentProfileId = linkStudentId;

    const primary = await createCourse('primary');
    ids.primaryId = primary.courseId;
    ids.primaryGroupId = primary.groupId;
    const [intro, gained] = await db
      .insert(schema.lesson)
      .values([
        {
          title: 'Intro',
          slug: 'intro',
          courseId: primary.courseId,
          sectionId: primary.sectionId,
          order: 1,
          note: '<p>Hello</p>'
        },
        {
          title: 'Week 4 deep dive',
          slug: 'week-4',
          courseId: primary.courseId,
          sectionId: primary.sectionId,
          order: 2
        }
      ])
      .returning();
    ids.primaryIntroId = intro!.id;
    ids.primaryGainedId = gained!.id;
    const primaryQuiz = await addQuiz(primary.courseId, primary.sectionId);
    ids.primaryQuizId = primaryQuiz.exerciseId;
    ids.primaryQuestionId = primaryQuiz.questionId;
    ids.primaryOptionId = primaryQuiz.optionIds[0]!;

    const copy = await createCourse('copy');
    ids.copyId = copy.courseId;
    ids.copyGroupId = copy.groupId;
    const [copyIntro, bonus] = await db
      .insert(schema.lesson)
      .values([
        {
          title: 'Intro',
          slug: 'intro',
          courseId: copy.courseId,
          sectionId: copy.sectionId,
          order: 1,
          note: '<p>Hello</p>',
          lessonAt: '2026-08-23T10:00:00.000Z'
        },
        { title: 'Bonus', slug: 'bonus', courseId: copy.courseId, sectionId: copy.sectionId, order: 2 }
      ])
      .returning();
    ids.copyIntroId = copyIntro!.id;
    ids.copyBonusId = bonus!.id;
    const copyQuiz = await addQuiz(copy.courseId, copy.sectionId);
    ids.copyQuizId = copyQuiz.exerciseId;
    ids.copyQuestionId = copyQuiz.questionId;
    ids.copyOptionId = copyQuiz.optionIds[0]!;

    const [cohort] = await db
      .insert(schema.cohort)
      .values({ organizationId, name: `August ${suffix}` })
      .returning();
    ids.cohortId = cohort!.id;
    const [linkGroup] = await db
      .insert(schema.group)
      .values({ name: `link-${suffix}`, organizationId })
      .returning();
    ids.linkGroupId = linkGroup!.id;
    const [link] = await db
      .insert(schema.cohortCourse)
      .values({ cohortId: cohort!.id, courseId: copy.courseId, groupId: linkGroup!.id })
      .returning();
    ids.linkId = link!.id;

    const [linkStudent] = await db
      .insert(schema.groupmember)
      .values({ groupId: linkGroup!.id, profileId: linkStudentId, roleId: ROLE.STUDENT })
      .returning();
    const [directStudent] = await db
      .insert(schema.groupmember)
      .values({ groupId: copy.groupId, profileId: directStudentId, roleId: ROLE.STUDENT })
      .returning();
    ids.linkStudentMemberId = linkStudent!.id;
    ids.directStudentMemberId = directStudent!.id;

    await db.insert(schema.lessonCompletion).values([
      { lessonId: copyIntro!.id, profileId: linkStudentId, groupMemberId: linkStudent!.id, isComplete: true },
      { lessonId: copyIntro!.id, profileId: directStudentId, groupMemberId: directStudent!.id, isComplete: true }
    ]);
    const [submission] = await db
      .insert(schema.submission)
      .values({
        exerciseId: copyQuiz.exerciseId,
        courseId: copy.courseId,
        submittedBy: linkStudent!.id,
        gradingState: 'awaiting_manual',
        statusId: 1
      })
      .returning();
    ids.submissionId = submission!.id;
    await db.insert(schema.questionAnswer).values({
      questionId: copyQuiz.questionId,
      submissionId: submission!.id,
      groupMemberId: linkStudent!.id,
      answerData: { type: 'RADIO', optionId: copyQuiz.optionIds[0]! }
    });
    await db.insert(schema.cohortCourseItemOverride).values({
      cohortCourseId: link!.id,
      exerciseId: copyQuiz.exerciseId,
      dueBy: '2026-09-01T09:00:00.000Z'
    });
  });

  afterAll(async () => {
    if (!organizationId) return;

    const courseIds = (
      await db
        .select({ id: schema.course.id })
        .from(schema.course)
        .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
        .where(eq(schema.group.organizationId, organizationId))
    ).map((row) => row.id);
    if (courseIds.length > 0) {
      await db.delete(schema.courseMerge).where(eq(schema.courseMerge.organizationId, organizationId));
      if (ids.submissionId) {
        await db.delete(schema.questionAnswer).where(eq(schema.questionAnswer.submissionId, ids.submissionId));
      }
      await db.delete(schema.submission).where(inArray(schema.submission.courseId, courseIds));
      await db.delete(schema.cohortCourse).where(inArray(schema.cohortCourse.courseId, courseIds));
      const exerciseIds = (
        await db
          .select({ id: schema.exercise.id })
          .from(schema.exercise)
          .where(inArray(schema.exercise.courseId, courseIds))
      ).map((row) => row.id);
      if (exerciseIds.length > 0) {
        const questionIds = (
          await db
            .select({ id: schema.question.id })
            .from(schema.question)
            .where(inArray(schema.question.exerciseId, exerciseIds))
        ).map((row) => row.id);
        if (questionIds.length > 0) {
          await db.delete(schema.option).where(inArray(schema.option.questionId, questionIds));
        }
        await db.delete(schema.question).where(inArray(schema.question.exerciseId, exerciseIds));
        await db.delete(schema.exercise).where(inArray(schema.exercise.id, exerciseIds));
      }
      const lessonIds = (
        await db.select({ id: schema.lesson.id }).from(schema.lesson).where(inArray(schema.lesson.courseId, courseIds))
      ).map((row) => row.id);
      if (lessonIds.length > 0) {
        await db.delete(schema.lessonCompletion).where(inArray(schema.lessonCompletion.lessonId, lessonIds));
        await db.delete(schema.lesson).where(inArray(schema.lesson.id, lessonIds));
      }
      await db.delete(schema.courseSection).where(inArray(schema.courseSection.courseId, courseIds));
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    }
    await db.delete(schema.cohort).where(eq(schema.cohort.organizationId, organizationId));
    const groupIds = (
      await db.select({ id: schema.group.id }).from(schema.group).where(eq(schema.group.organizationId, organizationId))
    ).map((row) => row.id);
    if (groupIds.length > 0) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
  });

  it('plans the match, the schedule override and the copy-only lesson', async () => {
    const plan = await buildCourseMergePlan(organizationId, {
      primaryCourseId: ids.primaryId,
      copyCourseIds: [ids.copyId]
    });

    expect(plan.conflicts).toEqual([]);
    const intro = plan.items.find((item) => item.itemId === ids.primaryIntroId)!;
    expect(intro.cells[ids.copyId]).toMatchObject({ class: 'schedule', copyItemId: ids.copyIntroId });
    expect(plan.items.find((item) => item.itemId === ids.primaryGainedId)!.cells[ids.copyId]!.class).toBe('missing');
    expect(plan.onlyInCopy.map((item) => item.itemId)).toEqual([ids.copyBonusId]);
    expect(plan.copies[0]).toMatchObject({ directStudentsTarget: 'link', directStudentCount: 1 });
  });

  it('merges the copy into the primary course and undoes it, including activity added since', async () => {
    const merge = await createCourseMergeRequest(organizationId, adminId, {
      selection: { primaryCourseId: ids.primaryId, copyCourseIds: [ids.copyId] },
      actions: {
        addToPrimary: [{ copyCourseId: ids.copyId, itemType: 'lesson', itemId: ids.copyBonusId }],
        lockForCohort: [],
        rejectMatches: []
      },
      copies: [],
      title: 'Data Analysis'
    });
    await runCourseMerge(merge!.id);

    const completed = await getCourseMerge(merge!.id);
    expect(completed?.status).toBe('COMPLETED');

    const [copyCourse] = await db.select().from(schema.course).where(eq(schema.course.id, ids.copyId));
    expect(copyCourse).toMatchObject({ status: 'MERGED', mergedIntoCourseId: ids.primaryId, isPublished: false });
    const [primaryCourse] = await db.select().from(schema.course).where(eq(schema.course.id, ids.primaryId));
    expect(primaryCourse?.title).toBe('Data Analysis');

    const [link] = await db.select().from(schema.cohortCourse).where(eq(schema.cohortCourse.id, ids.linkId));
    expect(link?.courseId).toBe(ids.primaryId);
    const [directStudent] = await db
      .select()
      .from(schema.groupmember)
      .where(eq(schema.groupmember.id, ids.directStudentMemberId));
    expect(directStudent?.groupId).toBe(ids.linkGroupId);

    const completions = await db
      .select({ lessonId: schema.lessonCompletion.lessonId })
      .from(schema.lessonCompletion)
      .where(inArray(schema.lessonCompletion.groupMemberId, [ids.linkStudentMemberId, ids.directStudentMemberId]));
    expect(completions.map((row) => row.lessonId)).toEqual([ids.primaryIntroId, ids.primaryIntroId]);

    const [submission] = await db.select().from(schema.submission).where(eq(schema.submission.id, ids.submissionId));
    expect(submission).toMatchObject({ exerciseId: ids.primaryQuizId, courseId: ids.primaryId });
    const [answer] = await db
      .select({ questionId: schema.questionAnswer.questionId, answerData: schema.questionAnswer.answerData })
      .from(schema.questionAnswer)
      .where(eq(schema.questionAnswer.submissionId, ids.submissionId));
    expect(answer?.questionId).toBe(ids.primaryQuestionId);
    expect(answer?.answerData).toEqual({ type: 'RADIO', optionId: ids.primaryOptionId });

    const [cohortDueDate] = await db
      .select()
      .from(schema.cohortCourseItemOverride)
      .where(
        and(
          eq(schema.cohortCourseItemOverride.cohortCourseId, ids.linkId),
          eq(schema.cohortCourseItemOverride.exerciseId, ids.primaryQuizId)
        )
      );
    expect(new Date(cohortDueDate!.dueBy!).toISOString()).toBe('2026-09-01T09:00:00.000Z');

    const [override] = await db
      .select()
      .from(schema.cohortCourseItemOverride)
      .where(
        and(
          eq(schema.cohortCourseItemOverride.cohortCourseId, ids.linkId),
          eq(schema.cohortCourseItemOverride.lessonId, ids.primaryIntroId)
        )
      );
    expect(new Date(override!.lessonAt!).toISOString()).toBe('2026-08-23T10:00:00.000Z');

    const [bonus] = await db.select().from(schema.lesson).where(eq(schema.lesson.id, ids.copyBonusId));
    expect(bonus?.courseId).toBe(ids.primaryId);

    const roster = await db.select().from(schema.cohortMember).where(eq(schema.cohortMember.cohortId, ids.cohortId));
    expect(roster).toHaveLength(2);

    await db.insert(schema.lessonCompletion).values({
      lessonId: ids.primaryGainedId,
      profileId: ids.linkStudentProfileId,
      groupMemberId: ids.linkStudentMemberId,
      isComplete: true
    });
    const lateJoinerId = await createPerson('merge-late-joiner');
    const [lateJoiner] = await db
      .insert(schema.groupmember)
      .values({ groupId: ids.linkGroupId, profileId: lateJoinerId, roleId: ROLE.STUDENT })
      .returning();
    await db.insert(schema.lessonCompletion).values({
      lessonId: ids.primaryIntroId,
      profileId: lateJoinerId,
      groupMemberId: lateJoiner!.id,
      isComplete: true
    });

    const preview = await previewCourseMergeRevert(organizationId, merge!.id);
    expect(preview.restoredItems).toEqual([
      { copyCourseId: ids.copyId, itemType: 'lesson', itemId: ids.primaryGainedId }
    ]);

    const previousStatus = await claimCourseMergeRevert(organizationId, merge!.id);
    expect(previousStatus).toBe('COMPLETED');
    await revertCourseMerge(organizationId, merge!.id, adminId, previousStatus);

    const reverted = await getCourseMerge(merge!.id);
    expect(reverted?.status).toBe('REVERTED');
    const [restoredCopy] = await db.select().from(schema.course).where(eq(schema.course.id, ids.copyId));
    expect(restoredCopy).toMatchObject({ status: 'ACTIVE', mergedIntoCourseId: null, isPublished: true });
    const [restoredPrimary] = await db.select().from(schema.course).where(eq(schema.course.id, ids.primaryId));
    expect(restoredPrimary?.title).toBe('Data Analysis primary');

    const [restoredLink] = await db.select().from(schema.cohortCourse).where(eq(schema.cohortCourse.id, ids.linkId));
    expect(restoredLink?.courseId).toBe(ids.copyId);
    const [restoredDirect] = await db
      .select()
      .from(schema.groupmember)
      .where(eq(schema.groupmember.id, ids.directStudentMemberId));
    expect(restoredDirect?.groupId).toBe(ids.copyGroupId);

    const [restoredSubmission] = await db
      .select()
      .from(schema.submission)
      .where(eq(schema.submission.id, ids.submissionId));
    expect(restoredSubmission).toMatchObject({ exerciseId: ids.copyQuizId, courseId: ids.copyId });
    const [restoredAnswer] = await db
      .select({ questionId: schema.questionAnswer.questionId, answerData: schema.questionAnswer.answerData })
      .from(schema.questionAnswer)
      .where(eq(schema.questionAnswer.submissionId, ids.submissionId));
    expect(restoredAnswer?.questionId).toBe(ids.copyQuestionId);
    expect(restoredAnswer?.answerData).toEqual({ type: 'RADIO', optionId: ids.copyOptionId });

    const [lateCompletion] = await db
      .select({ lessonId: schema.lessonCompletion.lessonId })
      .from(schema.lessonCompletion)
      .where(eq(schema.lessonCompletion.groupMemberId, lateJoiner!.id));
    expect(lateCompletion?.lessonId).toBe(ids.copyIntroId);

    const overrides = await db
      .select()
      .from(schema.cohortCourseItemOverride)
      .where(eq(schema.cohortCourseItemOverride.cohortCourseId, ids.linkId));
    expect(overrides.map((row) => row.exerciseId)).toEqual([ids.copyQuizId]);
    const restoredRoster = await db
      .select()
      .from(schema.cohortMember)
      .where(eq(schema.cohortMember.cohortId, ids.cohortId));
    expect(restoredRoster).toHaveLength(0);
    const [restoredBonus] = await db.select().from(schema.lesson).where(eq(schema.lesson.id, ids.copyBonusId));
    expect(restoredBonus?.courseId).toBe(ids.copyId);

    const [clone] = await db
      .select()
      .from(schema.lesson)
      .where(and(eq(schema.lesson.courseId, ids.copyId), eq(schema.lesson.sourceId, ids.primaryGainedId)));
    expect(clone?.title).toBe('Week 4 deep dive');
    const linkStudentCompletions = await db
      .select({ lessonId: schema.lessonCompletion.lessonId })
      .from(schema.lessonCompletion)
      .where(eq(schema.lessonCompletion.groupMemberId, ids.linkStudentMemberId));
    expect(linkStudentCompletions.map((row) => row.lessonId).sort()).toEqual([ids.copyIntroId, clone!.id].sort());
  });

  it('undo keeps lessons added since the merge and returns each answer to its own copy', async () => {
    const primary = await createCourse('undo-primary');
    const undoPrimaryQuiz = await addQuiz(primary.courseId, primary.sectionId);
    const copies = [];
    for (const label of ['undo-a', 'undo-b']) {
      const copy = await createCourse(label);
      const quiz = await addQuiz(copy.courseId, copy.sectionId);
      const [cohort] = await db
        .insert(schema.cohort)
        .values({ organizationId, name: `${label}-${suffix}` })
        .returning();
      const [linkGroup] = await db
        .insert(schema.group)
        .values({ name: `${label}-link-${suffix}`, organizationId })
        .returning();
      await db
        .insert(schema.cohortCourse)
        .values({ cohortId: cohort!.id, courseId: copy.courseId, groupId: linkGroup!.id });
      copies.push({ ...copy, quiz, linkGroupId: linkGroup!.id });
    }
    const [firstCopy, secondCopy] = copies as [(typeof copies)[number], (typeof copies)[number]];

    const [weekTwo] = await db
      .insert(schema.courseSection)
      .values({ courseId: firstCopy.courseId, title: 'Week 2', order: 2 })
      .returning();
    const [weekTwoLesson] = await db
      .insert(schema.lesson)
      .values({ title: 'Pivot tables', slug: 'pivot', courseId: firstCopy.courseId, sectionId: weekTwo!.id, order: 4 })
      .returning();

    const submissionIds: string[] = [];
    const studentMemberIds: string[] = [];
    for (const copy of copies) {
      const [student] = await db
        .insert(schema.groupmember)
        .values({
          groupId: copy.linkGroupId,
          profileId: await createPerson('merge-undo-student'),
          roleId: ROLE.STUDENT
        })
        .returning();
      const [submission] = await db
        .insert(schema.submission)
        .values({
          exerciseId: copy.quiz.exerciseId,
          courseId: copy.courseId,
          submittedBy: student!.id,
          gradingState: 'awaiting_manual',
          statusId: 1
        })
        .returning();
      await db.insert(schema.questionAnswer).values({
        questionId: copy.quiz.questionId,
        submissionId: submission!.id,
        groupMemberId: student!.id,
        answerData: { type: 'RADIO', optionId: copy.quiz.optionIds[0]! }
      });
      submissionIds.push(submission!.id);
      studentMemberIds.push(student!.id);
    }

    const merge = await createCourseMergeRequest(organizationId, adminId, {
      selection: { primaryCourseId: primary.courseId, copyCourseIds: [firstCopy.courseId, secondCopy.courseId] },
      actions: {
        addToPrimary: [{ copyCourseId: firstCopy.courseId, itemType: 'lesson', itemId: weekTwoLesson!.id }],
        lockForCohort: [],
        rejectMatches: []
      },
      copies: []
    });
    await runCourseMerge(merge!.id);
    expect((await getCourseMerge(merge!.id))?.status).toBe('COMPLETED');

    const [mergedSection] = await db
      .select()
      .from(schema.courseSection)
      .where(and(eq(schema.courseSection.courseId, primary.courseId), eq(schema.courseSection.title, 'Week 2')));
    const [lateLesson] = await db
      .insert(schema.lesson)
      .values({
        title: 'Added after the merge',
        slug: 'added-later',
        courseId: primary.courseId,
        sectionId: mergedSection!.id,
        order: 9
      })
      .returning();

    const answeredSinceIds: string[] = [];
    for (const memberId of studentMemberIds) {
      const [submission] = await db
        .insert(schema.submission)
        .values({
          exerciseId: undoPrimaryQuiz.exerciseId,
          courseId: primary.courseId,
          submittedBy: memberId,
          gradingState: 'awaiting_manual',
          statusId: 1
        })
        .returning();
      await db.insert(schema.questionAnswer).values({
        questionId: undoPrimaryQuiz.questionId,
        submissionId: submission!.id,
        groupMemberId: memberId,
        answerData: { type: 'RADIO', optionId: undoPrimaryQuiz.optionIds[0]! }
      });
      answeredSinceIds.push(submission!.id);
    }

    const previousStatus = await claimCourseMergeRevert(organizationId, merge!.id);
    await revertCourseMerge(organizationId, merge!.id, adminId, previousStatus);

    const [keptLesson] = await db.select().from(schema.lesson).where(eq(schema.lesson.id, lateLesson!.id));
    expect(keptLesson).toMatchObject({ courseId: primary.courseId, sectionId: mergedSection!.id });
    const [returnedLesson] = await db.select().from(schema.lesson).where(eq(schema.lesson.id, weekTwoLesson!.id));
    expect(returnedLesson).toMatchObject({ courseId: firstCopy.courseId, sectionId: weekTwo!.id });

    const answers = await db
      .select({ submissionId: schema.questionAnswer.submissionId, answerData: schema.questionAnswer.answerData })
      .from(schema.questionAnswer)
      .where(inArray(schema.questionAnswer.submissionId, [...submissionIds, ...answeredSinceIds]));
    const optionBySubmission = new Map(answers.map((row) => [row.submissionId, row.answerData]));
    copies.forEach((copy, index) => {
      const ownOption = { type: 'RADIO', optionId: copy.quiz.optionIds[0]! };
      expect(optionBySubmission.get(submissionIds[index]!)).toEqual(ownOption);
      expect(optionBySubmission.get(answeredSinceIds[index]!)).toEqual(ownOption);
    });

    await db
      .delete(schema.questionAnswer)
      .where(inArray(schema.questionAnswer.submissionId, [...submissionIds, ...answeredSinceIds]));
  });

  it('rolls back a copy whose transaction fails and leaves the merge undoable', async () => {
    const [unlinked] = await db
      .insert(schema.group)
      .values({ name: `unlinked-${suffix}`, organizationId })
      .returning();
    const [lonelyCourse] = await db
      .insert(schema.course)
      .values({
        title: 'Data Analysis lonely',
        description: 'Merge fixture',
        groupId: unlinked!.id,
        slug: `merge-lonely-${suffix}`
      })
      .returning();
    const [lonelyStudent] = await db
      .insert(schema.groupmember)
      .values({ groupId: unlinked!.id, profileId: await createPerson('merge-lonely-student'), roleId: ROLE.STUDENT })
      .returning();

    const request: TCourseMergeRecord['request'] = {
      selection: { primaryCourseId: ids.primaryId, copyCourseIds: [lonelyCourse!.id] },
      actions: { addToPrimary: [], lockForCohort: [], rejectMatches: [] },
      copies: [{ courseId: lonelyCourse!.id, cohort: { cohortId: randomUUID() }, syncRoster: true }]
    };
    const merge = await createCourseMerge({
      organizationId,
      primaryCourseId: ids.primaryId,
      copyCourseIds: [lonelyCourse!.id],
      plan: { request, copies: [] },
      createdByProfileId: adminId
    });

    await expect(runCourseMerge(merge!.id)).rejects.toThrow();

    const failed = await getCourseMerge(merge!.id);
    expect(failed?.status).toBe('FAILED');
    const [untouched] = await db.select().from(schema.course).where(eq(schema.course.id, lonelyCourse!.id));
    expect(untouched?.status).toBe('ACTIVE');
    const links = await db.select().from(schema.cohortCourse).where(eq(schema.cohortCourse.groupId, unlinked!.id));
    expect(links).toHaveLength(0);
    const [student] = await db.select().from(schema.groupmember).where(eq(schema.groupmember.id, lonelyStudent!.id));
    expect(student?.groupId).toBe(unlinked!.id);
  });

  it('blocks a merge when two copies would move the same student into the primary course', async () => {
    const sharedStudentId = await createPerson('merge-shared-student');
    const copyIds: string[] = [];
    for (const label of ['shared-a', 'shared-b']) {
      const copy = await createCourse(label);
      copyIds.push(copy.courseId);
      await db
        .insert(schema.groupmember)
        .values({ groupId: copy.groupId, profileId: sharedStudentId, roleId: ROLE.STUDENT });
      for (const batch of ['one', 'two']) {
        const [cohort] = await db
          .insert(schema.cohort)
          .values({ organizationId, name: `${label}-${batch}-${suffix}` })
          .returning();
        const [group] = await db
          .insert(schema.group)
          .values({ name: `${label}-${batch}-${suffix}`, organizationId })
          .returning();
        await db
          .insert(schema.cohortCourse)
          .values({ cohortId: cohort!.id, courseId: copy.courseId, groupId: group!.id });
      }
    }

    const plan = await buildCourseMergePlan(organizationId, { primaryCourseId: ids.primaryId, copyCourseIds: copyIds });

    expect(plan.copies.map((copy) => copy.directStudentsTarget)).toEqual(['primary_direct', 'primary_direct']);
    expect(plan.conflicts).toContainEqual(
      expect.objectContaining({ code: 'STUDENT_ALREADY_ENROLLED', courseId: copyIds[1], profileIds: [sharedStudentId] })
    );
  });

  it('blocks a merge when one cohort is linked to the primary and a copy', async () => {
    await db.insert(schema.cohortCourse).values({ cohortId: ids.cohortId, courseId: ids.primaryId });

    const plan = await buildCourseMergePlan(organizationId, {
      primaryCourseId: ids.primaryId,
      copyCourseIds: [ids.copyId]
    });
    expect(plan.conflicts.map((conflict) => conflict.code)).toContain('COHORT_LINKED_TWICE');
    await expect(
      createCourseMergeRequest(organizationId, adminId, {
        selection: { primaryCourseId: ids.primaryId, copyCourseIds: [ids.copyId] },
        actions: { addToPrimary: [], lockForCohort: [], rejectMatches: [] },
        copies: []
      })
    ).rejects.toMatchObject({ code: 'MERGE_BLOCKED' });
  });
});
