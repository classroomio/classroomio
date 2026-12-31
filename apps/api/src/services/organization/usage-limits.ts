import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import {
  countAccountCourses,
  countAccountStudents,
  countAccountTeamSeats,
  sumAccountStorageBytes
} from '@cio/db/queries/limits';
import { countOrgTemplates } from '@cio/db/queries/course';
import { sumTranscriptionAllowanceMinutes } from '@cio/db/queries/transcription';
import { startOfCurrentMonthUtc } from '@cio/utils/functions';
import { toResourceUsage, type ResourceUsage } from '@cio/utils/plans';

export type OrganizationUsageLimits = {
  students: ResourceUsage;
  teamMembers: ResourceUsage;
  academies: ResourceUsage;
  templates: ResourceUsage;
  courses: ResourceUsage;
  storageBytes: ResourceUsage;
  transcriptionMinutes: ResourceUsage;
};

/**
 * Current usage and effective limit (plan plus active add-ons and overrides) for each metered resource. Learners,
 * team seats, courses and storage are pooled across the parent organization and its academies, with learners and team
 * members counted once per person and including pending invites. Storage is in bytes. Transcription minutes are the
 * month's included minutes used, before bought minutes. A `limit` of `null` means unlimited.
 */
export async function getOrganizationUsageLimits(organization: { id: string }): Promise<OrganizationUsageLimits> {
  const effective = await getEffectiveOrgLimits(organization.id);
  const { accountOrgIds, limits } = effective;

  const [studentsUsed, templatesUsed, teamSeatsUsed, coursesUsed, storageBytesUsed, transcriptionMinutesUsed] =
    await Promise.all([
      countAccountStudents(accountOrgIds),
      countOrgTemplates(organization.id),
      countAccountTeamSeats(accountOrgIds),
      countAccountCourses(accountOrgIds),
      sumAccountStorageBytes(accountOrgIds),
      sumTranscriptionAllowanceMinutes(effective.accountRootId, startOfCurrentMonthUtc())
    ]);

  return {
    students: toResourceUsage(studentsUsed, limits.students.limit),
    teamMembers: toResourceUsage(teamSeatsUsed, limits.teamMembers.limit),
    academies: toResourceUsage(accountOrgIds.length, limits.academies.limit),
    templates: toResourceUsage(templatesUsed, limits.templates.limit),
    courses: toResourceUsage(coursesUsed, limits.courses.limit),
    storageBytes: toResourceUsage(storageBytesUsed, limits.storageBytes.limit),
    transcriptionMinutes: toResourceUsage(transcriptionMinutesUsed, limits.transcriptionMinutes.limit)
  };
}
