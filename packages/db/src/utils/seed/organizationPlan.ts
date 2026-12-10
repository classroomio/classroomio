import { and, db, eq, organizationPlan } from '@db/drizzle';

type SeedOrganizationPlanInput = {
  orgId: string;
  planName: 'EARLY_ADOPTER' | 'ENTERPRISE' | 'STARTER' | 'GROWTH' | 'SCALE';
  subscriptionId: string;
};

async function seedOrganizationPlan({ orgId, planName, subscriptionId }: SeedOrganizationPlanInput) {
  const existing = await db
    .select()
    .from(organizationPlan)
    .where(
      and(
        eq(organizationPlan.orgId, orgId),
        eq(organizationPlan.planName, planName),
        eq(organizationPlan.isActive, true)
      )
    );

  if (existing.length > 0) {
    console.log(`   ✓ ${planName} organization plan already exists, skipping`);
    return;
  }

  await db.insert(organizationPlan).values({
    orgId,
    planName,
    isActive: true,
    subscriptionId,
    provider: 'seed'
  });
  console.log(`   ✓ Inserted ${planName} organization plan`);
}

export async function seedEnterpriseOrganizationPlan({ enterpriseOrgId }: { enterpriseOrgId: string }) {
  await seedOrganizationPlan({
    orgId: enterpriseOrgId,
    planName: 'ENTERPRISE',
    subscriptionId: 'seed-coursera-test-enterprise'
  });
}

export async function seedTestOrganizationPlan({ testOrgId }: { testOrgId: string }) {
  const existing = await db
    .select()
    .from(organizationPlan)
    .where(
      and(
        eq(organizationPlan.orgId, testOrgId),
        eq(organizationPlan.planName, 'ENTERPRISE'),
        eq(organizationPlan.isActive, true)
      )
    );

  if (existing.length > 0) {
    console.log('   ✓ Test organization plan already exists, skipping');
    return;
  }

  await db.insert(organizationPlan).values({
    orgId: testOrgId,
    planName: 'ENTERPRISE',
    isActive: true,
    subscriptionId: 'seed-udemy-test-enterprise',
    provider: 'seed'
  });
  console.log('   ✓ Inserted test organization plan (ENTERPRISE for udemy-test demo)');
}

export async function seedEarlyAdopterOrganizationPlan({ earlyAdopterOrgId }: { earlyAdopterOrgId: string }) {
  await seedOrganizationPlan({
    orgId: earlyAdopterOrgId,
    planName: 'EARLY_ADOPTER',
    subscriptionId: 'seed-skillshare-test-early-adopter'
  });
}

export async function seedStarterOrganizationPlan({ starterOrgId }: { starterOrgId: string }) {
  await seedOrganizationPlan({
    orgId: starterOrgId,
    planName: 'STARTER',
    subscriptionId: 'seed-starter-test-starter'
  });
}

export async function seedGrowthOrganizationPlan({ growthOrgId }: { growthOrgId: string }) {
  await seedOrganizationPlan({
    orgId: growthOrgId,
    planName: 'GROWTH',
    subscriptionId: 'seed-growth-test-growth'
  });
}

export async function seedScaleOrganizationPlan({ scaleOrgId }: { scaleOrgId: string }) {
  await seedOrganizationPlan({
    orgId: scaleOrgId,
    planName: 'SCALE',
    subscriptionId: 'seed-scale-test-scale'
  });
}
