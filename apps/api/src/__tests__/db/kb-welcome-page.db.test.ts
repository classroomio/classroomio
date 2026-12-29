import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import {
  claimKbWelcomePageState,
  countOrganizationKbPagesByOwner,
  getKbWelcomePageState,
  softDeleteKbPage
} from '@cio/db/queries/kb';
import { updateOrganization } from '@cio/db/queries/organization';
import { getKbPageBlocks } from '@cio/core/services/block/kb-page-block';
import { ROLE } from '@cio/utils/constants/roles';
import { KB_WELCOME_TEMPLATE_ID, getKbBuiltInTemplateById } from '@cio/utils/constants/kb-page-templates';
import { createKbWelcomePage, ensureKbWelcomePage } from '@api/services/kb/welcome';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);
const WELCOME_TITLE = getKbBuiltInTemplateById(KB_WELCOME_TEMPLATE_ID)!.title;

describe.skipIf(!shouldRun)('Knowledge Base welcome page (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgIds: string[] = [];
  const userIds: string[] = [];

  const createProfile = async (label: string) => {
    const email = `${label}-${runId}@kb-welcome.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${runId}`, email });
    userIds.push(userRow.id);

    return userRow.id;
  };

  const createOrg = async (label: string) => {
    const orgId = randomUUID();
    await db
      .insert(schema.organization)
      .values({ id: orgId, name: `KB welcome ${label} ${runId}`, siteName: `kb-welcome-${label}-${runId}` });
    await db.insert(schema.organizationPlan).values({ orgId, planName: 'BASIC', isActive: true });
    orgIds.push(orgId);

    const creatorId = await createProfile(`${label}-creator`);
    const laterAdminId = await createProfile(`${label}-admin`);
    await db.insert(schema.organizationmember).values([
      { organizationId: orgId, profileId: creatorId, roleId: ROLE.ADMIN, status: 'ACTIVE' },
      { organizationId: orgId, profileId: laterAdminId, roleId: ROLE.ADMIN, status: 'ACTIVE' }
    ]);

    return { orgId, creatorId };
  };

  const listOrgPages = (orgId: string) =>
    db
      .select()
      .from(schema.kbPage)
      .where(and(eq(schema.kbPage.organizationId, orgId), isNull(schema.kbPage.deletedAt)));

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
  });

  afterAll(async () => {
    await db.delete(schema.kbPage).where(inArray(schema.kbPage.organizationId, orgIds));
    await db.delete(schema.block).where(inArray(schema.block.organizationId, orgIds));
    await db.delete(schema.kbSpace).where(inArray(schema.kbSpace.organizationId, orgIds));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, orgIds));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, orgIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgIds));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('adds one published team page, owned by the first admin, to an empty Knowledge Base', async () => {
    const { orgId, creatorId } = await createOrg('empty');

    await ensureKbWelcomePage(orgId, ROLE.TUTOR);

    const pages = await listOrgPages(orgId);
    expect(pages).toHaveLength(1);
    const [welcome] = pages;
    expect(welcome).toMatchObject({
      title: WELCOME_TITLE,
      ownerId: creatorId,
      origin: 'organization',
      visibility: 'team',
      status: 'published',
      isTemplate: false,
      parentId: null
    });

    const [space] = await db.select().from(schema.kbSpace).where(eq(schema.kbSpace.organizationId, orgId));
    expect(space).toMatchObject({ id: welcome.spaceId, name: 'Team', visibility: 'team' });

    const blocks = await getKbPageBlocks(welcome.id);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('note');
    expect(blocks[0].contents.en).toContain('What we are not');

    expect(await getKbWelcomePageState(orgId)).toBe('created');
    const [organization] = await db.select().from(schema.organization).where(eq(schema.organization.id, orgId));
    expect(organization.settings?.kb?.welcomePageId).toBe(welcome.id);
  });

  it('is idempotent, including for concurrent first loads', async () => {
    const { orgId } = await createOrg('concurrent');

    await Promise.all([
      ensureKbWelcomePage(orgId, ROLE.ADMIN),
      ensureKbWelcomePage(orgId, ROLE.ADMIN),
      ensureKbWelcomePage(orgId, ROLE.TUTOR)
    ]);
    await ensureKbWelcomePage(orgId, ROLE.ADMIN);

    expect(await listOrgPages(orgId)).toHaveLength(1);
  });

  it('never adds the page to a Knowledge Base that already has pages, even after they are deleted', async () => {
    const { orgId, creatorId } = await createOrg('existing');
    const [existing] = await db
      .insert(schema.kbPage)
      .values({ organizationId: orgId, ownerId: creatorId, origin: 'organization', title: 'Our handbook' })
      .returning();

    await ensureKbWelcomePage(orgId, ROLE.ADMIN);

    expect((await listOrgPages(orgId)).map((page) => page.title)).toEqual(['Our handbook']);
    expect(await getKbWelcomePageState(orgId)).toBe('skipped');

    await softDeleteKbPage(existing.id);
    await ensureKbWelcomePage(orgId, ROLE.ADMIN);

    expect(await listOrgPages(orgId)).toHaveLength(0);
  });

  it('counts trashed pages as existing pages', async () => {
    const { orgId, creatorId } = await createOrg('trashed');
    await db.insert(schema.kbPage).values({
      organizationId: orgId,
      ownerId: creatorId,
      origin: 'organization',
      title: 'Old page',
      deletedAt: new Date().toISOString()
    });

    await ensureKbWelcomePage(orgId, ROLE.ADMIN);

    expect(await listOrgPages(orgId)).toHaveLength(0);
    expect(await getKbWelcomePageState(orgId)).toBe('skipped');
  });

  it('does not come back after someone deletes it', async () => {
    const { orgId } = await createOrg('deleted');
    await ensureKbWelcomePage(orgId, ROLE.ADMIN);
    const [welcome] = await listOrgPages(orgId);

    await db.delete(schema.kbPage).where(eq(schema.kbPage.id, welcome.id));
    await ensureKbWelcomePage(orgId, ROLE.ADMIN);

    expect(await listOrgPages(orgId)).toHaveLength(0);
  });

  it('does nothing when a student loads the Knowledge Base', async () => {
    const { orgId } = await createOrg('student');

    await ensureKbWelcomePage(orgId, ROLE.STUDENT);

    expect(await listOrgPages(orgId)).toHaveLength(0);
    expect(await getKbWelcomePageState(orgId)).toBeNull();
  });

  it('uses an existing team space and never puts the page in a public space', async () => {
    const { orgId } = await createOrg('spaces');
    const [publicSpace, teamSpace] = await db
      .insert(schema.kbSpace)
      .values([
        { organizationId: orgId, name: 'Help center', slug: 'help-center', visibility: 'anyone', sortOrder: 0 },
        { organizationId: orgId, name: 'Handbook', slug: 'handbook', visibility: 'team', sortOrder: 1 }
      ])
      .returning();

    await ensureKbWelcomePage(orgId, ROLE.ADMIN);

    const [welcome] = await listOrgPages(orgId);
    expect(welcome.spaceId).toBe(teamSpace.id);
    expect(welcome.spaceId).not.toBe(publicSpace.id);
  });

  it('does not count the welcome page against the plan page limit', async () => {
    const { orgId, creatorId } = await createOrg('limit');

    await ensureKbWelcomePage(orgId, ROLE.ADMIN);

    expect(await listOrgPages(orgId)).toHaveLength(1);
    expect(await countOrganizationKbPagesByOwner(orgId, creatorId)).toBe(0);
  });

  it('keeps the welcome page state when other organization settings are saved', async () => {
    const { orgId } = await createOrg('settings');
    await ensureKbWelcomePage(orgId, ROLE.ADMIN);
    const [welcome] = await listOrgPages(orgId);

    await updateOrganization(orgId, { settings: { kb: { defaultVisibility: 'team' }, internalEnrollmentOnly: true } });

    const [organization] = await db.select().from(schema.organization).where(eq(schema.organization.id, orgId));
    expect(organization.settings?.kb).toMatchObject({
      welcomePage: 'created',
      welcomePageId: welcome.id,
      defaultVisibility: 'team'
    });
    expect(organization.settings?.internalEnrollmentOnly).toBe(true);
  });

  it('lets the demo seed add the page to an org that was skipped, but only once', async () => {
    const { orgId, creatorId } = await createOrg('seed');
    await db
      .insert(schema.kbPage)
      .values({ organizationId: orgId, ownerId: creatorId, origin: 'organization', title: 'Demo page' });
    await ensureKbWelcomePage(orgId, ROLE.ADMIN);
    expect(await getKbWelcomePageState(orgId)).toBe('skipped');

    expect(await createKbWelcomePage(orgId, creatorId, {})).toBeNull();
    expect(await createKbWelcomePage(orgId, creatorId, { overrideSkipped: true })).not.toBeNull();
    expect(await createKbWelcomePage(orgId, creatorId, { overrideSkipped: true })).toBeNull();

    expect((await listOrgPages(orgId)).map((page) => page.title).sort()).toEqual(['Demo page', WELCOME_TITLE]);
    expect(await claimKbWelcomePageState(orgId, 'created', { overrideSkipped: true })).toBe(false);
  });
});
