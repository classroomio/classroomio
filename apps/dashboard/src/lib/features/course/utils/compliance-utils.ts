import type { TCourseType } from '@cio/db/types';
import type { TComplianceSettings } from '@cio/utils/validation/course';
import type { UserEnrolledCourses } from '$features/course/types';
import { getCourseProgressCounts } from './functions';

export const DEFAULT_COMPLIANCE_SETTINGS = {
  retakeIntervalMonths: 12,
  gracePeriodDays: 0,
  reminderDaysBefore: [30, 7, 1],
  isMandatory: true,
  framework: null,
  maxRetakeAttempts: null
} satisfies TComplianceSettings;

export function isSelfPacedLikeCourse(courseType: TCourseType | null | undefined): boolean {
  return courseType === 'SELF_PACED' || courseType === 'COMPLIANCE';
}

type StudentComplianceStatus =
  | 'not_started'
  | 'in_progress'
  | 'compliant'
  | 'expiring_soon'
  | 'in_grace_period'
  | 'non_compliant'
  | 'waived'
  | null
  | undefined;

type StudentEnrolledCourse = UserEnrolledCourses[number];

function getCourseContentProgress(course: StudentEnrolledCourse) {
  const exercisesCompleted = typeof course.exercisesCompleted === 'number' ? course.exercisesCompleted : 0;
  const progressCounts = getCourseProgressCounts(course);
  const activitiesCompleted =
    'activitiesCompleted' in course && typeof course.activitiesCompleted === 'number' ? course.activitiesCompleted : 0;
  const totalItems = progressCounts.lessons + progressCounts.exercises + progressCounts.activities;

  if (totalItems <= 0) {
    return 0;
  }

  const completedItems = (course.progressRate ?? 0) + exercisesCompleted + activitiesCompleted;
  return Math.round((completedItems / totalItems) * 100);
}

export function getStudentCourseComplianceStatus(course: StudentEnrolledCourse): StudentComplianceStatus {
  if (course.type !== 'COMPLIANCE') {
    return null;
  }

  if (!('complianceStatus' in course)) {
    return null;
  }

  return course.complianceStatus as StudentComplianceStatus;
}

/**
 * Whether the current compliance cycle counts as done: waived, or completed
 * and still inside its validity window, whatever its status label. A cycle
 * only gets `validUntil` when it completes. Mirrors `complianceCycleIsCompleteSql`.
 */
export function isComplianceCycleComplete(
  complianceStatus: string | null | undefined,
  validUntil: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (complianceStatus === 'waived') return true;
  if (!validUntil) return false;

  return new Date(validUntil).getTime() > now.getTime();
}

export function isStudentCourseComplete(course: StudentEnrolledCourse) {
  if (course.type === 'COMPLIANCE') {
    const validUntil = 'complianceValidUntil' in course ? course.complianceValidUntil : null;

    return isComplianceCycleComplete(getStudentCourseComplianceStatus(course), validUntil);
  }

  return 'completedAt' in course && course.completedAt != null;
}

export function getStudentCourseProgressPercent(course: StudentEnrolledCourse) {
  return getCourseContentProgress(course);
}

export function getStudentCourseComplianceDate(course: StudentEnrolledCourse) {
  if (course.type !== 'COMPLIANCE') {
    return null;
  }

  const complianceStatus = getStudentCourseComplianceStatus(course);
  const validUntil = 'complianceValidUntil' in course ? (course.complianceValidUntil ?? null) : null;
  const dueDate = 'complianceDueDate' in course ? (course.complianceDueDate ?? null) : null;

  if (validUntil && isComplianceCycleComplete(complianceStatus, validUntil)) {
    return {
      labelKey: 'courses.course_card.valid_until',
      value: validUntil
    };
  }

  if (dueDate) {
    return {
      labelKey: 'courses.course_card.due_date',
      value: dueDate
    };
  }

  return null;
}

export function getStudentCourseComplianceStatusKey(course: StudentEnrolledCourse) {
  const complianceStatus = getStudentCourseComplianceStatus(course);
  return complianceStatus ? `course.navItem.compliance.status.${complianceStatus}` : null;
}

export function shouldShowStudentCourseComplianceStatusBadge(course: StudentEnrolledCourse) {
  const complianceStatus = getStudentCourseComplianceStatus(course);

  return !!complianceStatus && complianceStatus !== 'in_progress';
}

export function getStudentCourseComplianceStatusVariant(course: StudentEnrolledCourse) {
  const complianceStatus = getStudentCourseComplianceStatus(course);
  if (!complianceStatus) {
    return 'outline';
  }

  if (complianceStatus === 'compliant') {
    return 'success';
  }

  if (
    complianceStatus === 'expiring_soon' ||
    complianceStatus === 'in_progress' ||
    complianceStatus === 'in_grace_period'
  ) {
    return 'warning';
  }

  if (complianceStatus === 'non_compliant') {
    return 'destructive';
  }

  if (complianceStatus === 'waived') {
    return 'secondary';
  }

  return 'outline';
}

type LearnerComplianceLine = {
  status: NonNullable<StudentComplianceStatus>;
  dueDate: string | null;
  validUntil: string | null;
};

type LearnerComplianceFormatters = {
  formatDate: (value: string) => string;
  translate: (key: string, values?: Record<string, string | number>) => string;
};

export function getComplianceStatusVariant(status: StudentComplianceStatus) {
  if (status === 'compliant') return 'success';
  if (status === 'expiring_soon' || status === 'in_progress' || status === 'in_grace_period') return 'warning';
  if (status === 'non_compliant') return 'destructive';
  if (status === 'waived') return 'secondary';

  return 'outline';
}

export function getGraceEndsAt(dueDate: string | null, gracePeriodDays: number): Date | null {
  if (!dueDate) return null;

  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return null;

  return new Date(due.getTime() + gracePeriodDays * 24 * 60 * 60 * 1000);
}

export function getDaysUntil(value: string | null, now: Date): number | null {
  if (!value) return null;

  const target = new Date(value);
  if (Number.isNaN(target.getTime())) return null;

  return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
}

export function getLearnerComplianceLine(
  record: LearnerComplianceLine,
  gracePeriodDays: number,
  now: Date,
  { formatDate, translate }: LearnerComplianceFormatters
) {
  const key = (suffix: string) => `course.sidebar.compliance.line.${suffix}`;
  const due = record.dueDate ? formatDate(record.dueDate) : '';
  const valid = record.validUntil ? formatDate(record.validUntil) : '';

  if (record.status === 'compliant') {
    return [due && translate(key('due'), { date: due }), valid && translate(key('valid_until'), { date: valid })]
      .filter(Boolean)
      .join(' · ');
  }

  if (record.status === 'expiring_soon') {
    const days = getDaysUntil(record.validUntil ?? record.dueDate, now);

    return [
      valid ? translate(key('valid_until'), { date: valid }) : due && translate(key('due'), { date: due }),
      days !== null && translate(key('days_left'), { count: days })
    ]
      .filter(Boolean)
      .join(' · ');
  }

  if (record.status === 'in_grace_period') {
    const graceEnds = getGraceEndsAt(record.dueDate, gracePeriodDays);

    return [
      due && translate(key('was_due'), { date: due }),
      graceEnds && translate(key('grace_ends'), { date: formatDate(graceEnds.toISOString()) })
    ]
      .filter(Boolean)
      .join(' · ');
  }

  if (record.status === 'non_compliant') return due ? translate(key('overdue_since'), { date: due }) : '';
  if (record.status === 'waived')
    return due ? translate(key('waived_was_due'), { date: due }) : translate(key('waived'));

  return due ? translate(key('due'), { date: due }) : '';
}
