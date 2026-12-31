import { db, organization } from '@db/drizzle';

export async function seedOrganization({
  testOrgId,
  enterpriseOrgId,
  earlyAdopterOrgId,
  starterOrgId,
  growthOrgId,
  scaleOrgId,
  selectedOrganizationId
}: {
  testOrgId: string;
  enterpriseOrgId: string;
  earlyAdopterOrgId: string;
  starterOrgId: string;
  growthOrgId: string;
  scaleOrgId: string;
  selectedOrganizationId?: string;
}) {
  const existingOrgs = await db.select().from(organization);
  const existingOrgIds = existingOrgs.map((o) => o.id);

  const organizationsToInsert = [
    {
      id: testOrgId,
      name: 'Udemy Test',
      siteName: 'udemy-test',
      settings: {},
      landingpage: {},
      theme: '',
      customization: {
        apps: { comments: true },
        course: { grading: true, newsfeed: true },
        dashboard: { exercise: true, community: true, bannerText: '', bannerImage: '' }
      }
    },
    {
      id: enterpriseOrgId,
      name: 'Coursera Test',
      siteName: 'coursera-test',
      settings: {},
      landingpage: {},
      theme: '',
      customization: {
        apps: { comments: true },
        course: { grading: true, newsfeed: true },
        dashboard: { exercise: true, community: true, bannerText: '', bannerImage: '' }
      }
    },
    {
      id: earlyAdopterOrgId,
      name: 'Skillshare Test',
      siteName: 'skillshare-test',
      settings: {},
      landingpage: {},
      theme: '',
      customization: {
        apps: { comments: true },
        course: { grading: true, newsfeed: true },
        dashboard: { exercise: true, community: true, bannerText: '', bannerImage: '' }
      }
    },
    {
      id: starterOrgId,
      name: 'Starter Test',
      siteName: 'starter-test',
      settings: {},
      landingpage: {},
      theme: '',
      customization: {
        apps: { comments: true },
        course: { grading: true, newsfeed: true },
        dashboard: { exercise: true, community: true, bannerText: '', bannerImage: '' }
      }
    },
    {
      id: growthOrgId,
      name: 'Growth Test',
      siteName: 'growth-test',
      settings: {},
      landingpage: {},
      theme: '',
      customization: {
        apps: { comments: true },
        course: { grading: true, newsfeed: true },
        dashboard: { exercise: true, community: true, bannerText: '', bannerImage: '' }
      }
    },
    {
      id: scaleOrgId,
      name: 'Scale Test',
      siteName: 'scale-test',
      settings: {},
      landingpage: {},
      theme: '',
      customization: {
        apps: { comments: true },
        course: { grading: true, newsfeed: true },
        dashboard: { exercise: true, community: true, bannerText: '', bannerImage: '' }
      }
    }
  ].filter(
    (organizationToInsert) =>
      (!selectedOrganizationId || organizationToInsert.id === selectedOrganizationId) &&
      !existingOrgIds.includes(organizationToInsert.id)
  );

  if (organizationsToInsert.length > 0) {
    await db.insert(organization).values(organizationsToInsert);
    console.log(`   ✓ Inserted ${organizationsToInsert.length} organization(s)`);
  } else {
    console.log('   ✓ Organizations already exist, skipping');
  }
}
