import { countWorkspacesForAccount } from '@cio/db/queries/account';
import { sumOrganizationStorageBytes } from '@cio/db/queries/assets';
import { countOrgTemplates } from '@cio/db/queries/course';
import {
  countActiveStudents,
  countActiveTeamMembers,
  countPendingTeamMemberInvites
} from '@cio/db/queries/organization';
import { getPlanLimit, toResourceUsage, type ResourceUsage } from '@cio/utils/plans';

export type OrganizationUsageLimits = {
  students: ResourceUsage;
  teamMembers: ResourceUsage;
  academies: ResourceUsage;
  templates: ResourceUsage;
  storageBytes: ResourceUsage;
};

/**
 * Current usage and plan limit for each metered resource. Team members include pending invites, so an org cannot
 * invite past its limit. Storage is in bytes. A `limit` of `null` means unlimited.
 */
export async function getOrganizationUsageLimits(
  organization: { id: string; parentOrganizationId: string | null },
  planName: string | null | undefined
): Promise<OrganizationUsageLimits> {
  const academyRootId = organization.parentOrganizationId ?? organization.id;

  const [studentsUsed, templatesUsed, teamMembersUsed, pendingTeamMembers, academiesUsed, storageBytesUsed] =
    await Promise.all([
      countActiveStudents(organization.id),
      countOrgTemplates(organization.id),
      countActiveTeamMembers(organization.id),
      countPendingTeamMemberInvites(organization.id),
      countWorkspacesForAccount(academyRootId),
      sumOrganizationStorageBytes(organization.id)
    ]);

  const studentsLimit = getPlanLimit('students', planName);
  const teamMembersLimit = getPlanLimit('teamMembers', planName);
  const academiesLimit = getPlanLimit('academies', planName);
  const templatesLimit = getPlanLimit('templates', planName);
  const storageBytesLimit = getPlanLimit('storageBytes', planName);
  const teamMembersInUse = teamMembersUsed + pendingTeamMembers;

  return {
    students: toResourceUsage(studentsUsed, studentsLimit),
    teamMembers: toResourceUsage(teamMembersInUse, teamMembersLimit),
    academies: toResourceUsage(academiesUsed, academiesLimit),
    templates: toResourceUsage(templatesUsed, templatesLimit),
    storageBytes: toResourceUsage(storageBytesUsed, storageBytesLimit)
  };
}
