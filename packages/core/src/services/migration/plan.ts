import {
  getLiveMigrationTargets,
  getMigrationLessonBlocks,
  getMigrationSourceMaps,
  hasExerciseSubmissions,
  type TMigrationContentTargetKind
} from '@cio/db/queries/migration';
import { getCourseById } from '@cio/db/queries/course';
import { getOrganizationMembersByNormalizedEmails } from '@cio/db/queries/organization';
import type { TMigrationSourceKind, TMigrationSourceMap } from '@cio/db/types';
import { ROLE } from '@cio/utils/constants';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { type StudentSeatCandidate, findCountedStudentCandidates } from '../organization/student-capacity';
import {
  checkMigrationExercise,
  withAllowedQuestions,
  migrationBlockKey,
  migrationHash,
  type TMigrationFailedItem,
  type TMigrationItemCounts,
  type TPackageCourse
} from './write-course';

export type TMigrationPlanCourse = {
  sourceId: string;
  title: string;
  action: 'create' | 'update' | 'unchanged';
  counts: TMigrationItemCounts;
  failedItems: TMigrationFailedItem[];
  warnings: string[];
};

export type TMigrationPlanStudents = {
  total: number;
  staged: number;
  invalid: Array<{ sourceId: string; email: string; reason: 'STAFF_EMAIL' | 'ARCHIVED_MEMBER' }>;
  /** Staged students with a course to launch who need a new seat: new here, or pending with an expired or revoked invite. */
  newSeats: number;
  /** Free seats today, or null when the plan has no limit. */
  seatsAvailable: number | null;
};

export type TMigrationPlan = {
  courses: TMigrationPlanCourse[];
  students: TMigrationPlanStudents;
  warnings: string[];
  skipped: TMigrationConvertedPackage['skipped'];
};

type TPlanContext = {
  organizationId: string;
  sourceSystem: string;
  isPaidPlan: boolean;
};

type TCourseTally = Omit<TMigrationPlanCourse, 'sourceId' | 'title' | 'action'>;

async function liveMaps(
  context: TPlanContext,
  kind: TMigrationSourceKind,
  targetKind: TMigrationContentTargetKind,
  sourceIds: string[],
  courseId: string | null
) {
  if (!courseId || sourceIds.length === 0) return new Map<string, TMigrationSourceMap>();

  const rows = await getMigrationSourceMaps(context.organizationId, {
    sourceSystem: context.sourceSystem,
    sourceKind: kind,
    sourceIds
  });
  const live = await getLiveMigrationTargets(context.organizationId, {
    targetKind,
    targetIds: rows.map((row) => row.targetId),
    courseId
  });

  return new Map(rows.filter((row) => live.has(row.targetId)).map((row) => [row.sourceId, row]));
}

function tallyItem(tally: TCourseTally, mapped: TMigrationSourceMap | undefined, hash: string) {
  if (!mapped) tally.counts.created += 1;
  else if (mapped.contentHash === hash) tally.counts.unchanged += 1;
  else tally.counts.updated += 1;
}

async function planCourse(context: TPlanContext, course: TPackageCourse): Promise<TMigrationPlanCourse> {
  const tally: TCourseTally = { counts: { created: 0, updated: 0, unchanged: 0 }, failedItems: [], warnings: [] };

  const [courseMap] = await getMigrationSourceMaps(context.organizationId, {
    sourceSystem: context.sourceSystem,
    sourceKind: 'course',
    sourceIds: [course.sourceId]
  });
  const courseLive = courseMap
    ? (
        await getLiveMigrationTargets(context.organizationId, {
          targetKind: 'course',
          targetIds: [courseMap.targetId]
        })
      ).has(courseMap.targetId)
    : false;
  if (courseMap && !courseLive) {
    tally.warnings.push(`Course "${course.title}" was deleted in ClassroomIO; it will be created again`);
  }
  const courseId = courseLive ? courseMap!.targetId : null;
  const courseHash = migrationHash.course(course);
  const action = !courseId ? 'create' : courseMap!.contentHash === courseHash ? 'unchanged' : 'update';
  tallyItem(tally, courseId ? courseMap : undefined, courseHash);

  const sections = await liveMaps(
    context,
    'section',
    'course_section',
    course.sections.map((section) => section.sourceId),
    courseId
  );
  for (const section of course.sections)
    tallyItem(tally, sections.get(section.sourceId), migrationHash.section(section));

  const lessons = await liveMaps(
    context,
    'lesson',
    'lesson',
    course.lessons.map((lesson) => lesson.sourceId),
    courseId
  );
  let positional = 0;
  let held = 0;
  for (const lesson of course.lessons) {
    const lessonMap = lessons.get(lesson.sourceId);
    tallyItem(tally, lessonMap, migrationHash.lesson(lesson));
    if (!lessonMap && lesson.released === false) held += 1;

    const keys = lesson.blocks.map((block, index) => migrationBlockKey(lesson, block, index));
    const blockRows = lessonMap
      ? await getMigrationSourceMaps(context.organizationId, {
          sourceSystem: context.sourceSystem,
          sourceKind: 'block',
          sourceIds: keys
        })
      : [];
    const current = lessonMap
      ? await getMigrationLessonBlocks(
          context.organizationId,
          lessonMap.targetId,
          blockRows.map((row) => row.targetId)
        )
      : new Map<string, { type: string; version: number }>();
    const blockMaps = new Map(blockRows.map((row) => [row.sourceId, row]));

    for (const [index, block] of lesson.blocks.entries()) {
      if (!block.sourceId) positional += 1;
      const mapped = blockMaps.get(keys[index]!);
      const sameType = mapped && current.get(mapped.targetId)?.type === block.type;
      tallyItem(tally, sameType ? mapped : undefined, migrationHash.block(block));
    }
  }
  if (positional > 0) {
    tally.warnings.push(
      `${positional} block(s) have no sourceId and are matched by position, so inserting a block changes the ones after it`
    );
  }

  const exercises = await liveMaps(
    context,
    'exercise',
    'exercise',
    course.exercises.map((exercise) => exercise.sourceId),
    courseId
  );
  let courseIsLive: boolean | undefined;
  for (const sourceExercise of course.exercises) {
    const allowed = withAllowedQuestions(sourceExercise, context.isPaidPlan);
    const exercise = allowed.exercise;
    tally.failedItems.push(...allowed.failedItems);
    if (allowed.warning) tally.warnings.push(allowed.warning);
    const mapped = exercises.get(exercise.sourceId);
    const hash = migrationHash.exercise(exercise);
    if (mapped?.contentHash === hash) {
      tally.counts.unchanged += 1;
      continue;
    }
    const problem = checkMigrationExercise(exercise, context.isPaidPlan);
    if (problem) {
      tally.failedItems.push({ kind: 'exercise', sourceId: exercise.sourceId, title: exercise.title, reason: problem });
      continue;
    }
    if (!mapped && exercise.released === false) held += 1;
    if (mapped && courseId) {
      courseIsLive ??= Boolean((await getCourseById(courseId))[0]?.isPublished);
      if (courseIsLive) {
        tally.warnings.push(
          `Exercise "${exercise.title}" will not be updated because the course is live; edit it by hand`
        );
        continue;
      }
    }
    if (mapped && (await hasExerciseSubmissions(mapped.targetId))) {
      tally.warnings.push(`Exercise "${exercise.title}" has submissions, so its changes will not be applied`);
      continue;
    }
    tallyItem(tally, mapped, hash);
  }
  if (held > 0) {
    tally.warnings.push(
      `${held} lesson(s) and exercise(s) were not published in the source, so they are imported held back from students; release them in the course`
    );
  }

  return { sourceId: course.sourceId, title: course.title, action, ...tally };
}

async function planStudents(
  organizationId: string,
  pkg: TMigrationConvertedPackage,
  remainingSeats: number
): Promise<TMigrationPlanStudents> {
  const emails = pkg.students.map((student) => student.email.trim().toLowerCase());
  const members = new Map(
    (await getOrganizationMembersByNormalizedEmails(organizationId, emails)).map((member) => [
      member.normalizedEmail,
      member
    ])
  );

  const invalid: TMigrationPlanStudents['invalid'] = [];
  const seatCandidates: StudentSeatCandidate[] = [];
  for (const [index, student] of pkg.students.entries()) {
    const email = emails[index]!;
    const member = members.get(email);
    if (member && member.roleId !== ROLE.STUDENT) {
      invalid.push({ sourceId: student.sourceId, email, reason: 'STAFF_EMAIL' });
    } else if (member?.status === 'ARCHIVED') {
      invalid.push({ sourceId: student.sourceId, email, reason: 'ARCHIVED_MEMBER' });
    } else if (student.enrollments.length > 0 && (!member || (!member.profileId && member.hasLapsedInvite))) {
      seatCandidates.push({ email });
    }
  }
  const counted = await findCountedStudentCandidates(organizationId, seatCandidates);
  const newSeats = counted.filter((isCounted) => !isCounted).length;

  return {
    total: pkg.students.length,
    staged: pkg.students.length - invalid.length,
    invalid,
    newSeats,
    seatsAvailable: Number.isFinite(remainingSeats) ? remainingSeats : null
  };
}

/**
 * What a run of this package would do, without writing anything: per course, how many items would be created,
 * updated or left unchanged, the items that would fail, and whether the staged students fit today's free seats.
 */
export async function planMigration(input: {
  organizationId: string;
  sourceSystem: string;
  isPaidPlan: boolean;
  remainingSeats: number;
  package: TMigrationConvertedPackage;
}): Promise<TMigrationPlan> {
  const context: TPlanContext = {
    organizationId: input.organizationId,
    sourceSystem: input.sourceSystem,
    isPaidPlan: input.isPaidPlan
  };

  const courses: TMigrationPlanCourse[] = [];
  for (const course of input.package.courses) courses.push(await planCourse(context, course));

  const students = await planStudents(input.organizationId, input.package, input.remainingSeats);
  const warnings: string[] = [...((input.package as { warnings?: string[] }).warnings ?? [])];
  if (students.seatsAvailable !== null && students.newSeats > students.seatsAvailable) {
    warnings.push(
      `${students.newSeats} students need a new seat but ${students.seatsAvailable} are free today; seats are checked again at launch`
    );
  }

  return { courses, students, warnings, skipped: input.package.skipped };
}
