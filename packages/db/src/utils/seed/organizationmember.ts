import { db, organizationmember } from '@db/drizzle';

interface SeedOrganizationMember {
  testOrgId: string;
  adminUserId: string;
  studentUserId: string;
  enterpriseOrgId: string;
  enterpriseAdminUserId: string;
  enterpriseStudentUserId: string;
  earlyAdopterOrgId: string;
  earlyAdopterAdminUserId: string;
  earlyAdopterStudentUserId: string;
  starterOrgId: string;
  starterAdminUserId: string;
  starterStudentUserId: string;
  growthOrgId: string;
  growthAdminUserId: string;
  growthStudentUserId: string;
  scaleOrgId: string;
  scaleAdminUserId: string;
  scaleStudentUserId: string;
  selectedOrganizationId?: string;
}

export async function seedOrganizationMember({
  testOrgId,
  adminUserId,
  studentUserId,
  enterpriseOrgId,
  enterpriseAdminUserId,
  enterpriseStudentUserId,
  earlyAdopterOrgId,
  earlyAdopterAdminUserId,
  earlyAdopterStudentUserId,
  starterOrgId,
  starterAdminUserId,
  starterStudentUserId,
  growthOrgId,
  growthAdminUserId,
  growthStudentUserId,
  scaleOrgId,
  scaleAdminUserId,
  scaleStudentUserId,
  selectedOrganizationId
}: SeedOrganizationMember) {
  const existingOrgMembers = await db.select().from(organizationmember);
  const existingOrgMemberKeys = existingOrgMembers.map((om) => `${om.organizationId}-${om.profileId}`);

  const orgMembersToInsert = [
    {
      organizationId: testOrgId,
      roleId: 1, // ADMIN
      profileId: adminUserId,
      verified: false
    },
    {
      organizationId: testOrgId,
      roleId: 3, // STUDENT
      profileId: studentUserId,
      verified: false
    },
    {
      organizationId: enterpriseOrgId,
      roleId: 1, // ADMIN
      profileId: enterpriseAdminUserId,
      verified: false
    },
    {
      organizationId: enterpriseOrgId,
      roleId: 3, // STUDENT
      profileId: enterpriseStudentUserId,
      verified: false
    },
    {
      organizationId: earlyAdopterOrgId,
      roleId: 1, // ADMIN
      profileId: earlyAdopterAdminUserId,
      verified: false
    },
    {
      organizationId: earlyAdopterOrgId,
      roleId: 3, // STUDENT
      profileId: earlyAdopterStudentUserId,
      verified: false
    },
    {
      organizationId: starterOrgId,
      roleId: 1, // ADMIN
      profileId: starterAdminUserId,
      verified: false
    },
    {
      organizationId: starterOrgId,
      roleId: 3, // STUDENT
      profileId: starterStudentUserId,
      verified: false
    },
    {
      organizationId: growthOrgId,
      roleId: 1, // ADMIN
      profileId: growthAdminUserId,
      verified: false
    },
    {
      organizationId: growthOrgId,
      roleId: 3, // STUDENT
      profileId: growthStudentUserId,
      verified: false
    },
    {
      organizationId: scaleOrgId,
      roleId: 1, // ADMIN
      profileId: scaleAdminUserId,
      verified: false
    },
    {
      organizationId: scaleOrgId,
      roleId: 3, // STUDENT
      profileId: scaleStudentUserId,
      verified: false
    }
  ].filter(
    (organizationMemberToInsert) =>
      (!selectedOrganizationId || organizationMemberToInsert.organizationId === selectedOrganizationId) &&
      !existingOrgMemberKeys.includes(
        `${organizationMemberToInsert.organizationId}-${organizationMemberToInsert.profileId}`
      )
  );

  if (orgMembersToInsert.length > 0) {
    await db.insert(organizationmember).values(orgMembersToInsert);
    console.log(`   ✓ Inserted ${orgMembersToInsert.length} organization member(s)`);
  } else {
    console.log('   ✓ Organization members already exist, skipping');
  }
}
