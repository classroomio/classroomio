import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { searchKbPagesForAsk } from '@cio/db/queries/kb';
import { createOrganization } from '@cio/db/queries/organization';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('Ask AI only retrieves pages the reader may read (database)', () => {
  const suffix = `${Date.now()}`;
  const question = 'how do refunds work?';
  const profileIds: string[] = [];
  let organizationId = '';
  let otherOrganizationId = '';
  let authorId = '';
  let colleagueId = '';

  const createProfile = async (label: string) => {
    const email = `${label}-${suffix}@kb-ask.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${suffix}`, email });
    profileIds.push(userRow.id);

    return userRow.id;
  };

  const createSpace = async (orgId: string, visibility: 'team' | 'members' | 'anyone') => {
    const [space] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: orgId, name: `${visibility} space`, slug: `${visibility}-space`, visibility })
      .returning();

    return space.id;
  };

  const createPage = async (values: {
    orgId: string;
    spaceId: string | null;
    title: string;
    status: 'draft' | 'published';
    visibility?: 'private' | 'team';
    ownerId?: string;
  }) => {
    await db.insert(schema.kbPage).values({
      organizationId: values.orgId,
      ownerId: values.ownerId ?? authorId,
      title: values.title,
      slug: `${values.title.toLowerCase().replace(/\s+/g, '-')}-${suffix}`,
      plainText: 'Refunds are issued within 14 days of a request.',
      origin: 'organization',
      visibility: values.visibility ?? 'team',
      spaceId: values.spaceId,
      status: values.status
    });
  };

  const filler = 'Our onboarding covers accounts, billing and course setup. '.repeat(120);

  const titlesFor = async (scope: 'anonymous' | 'member' | 'team', ownerId: string | null = null) => {
    const rows = await searchKbPagesForAsk({ organizationId, question, scope, ownerId, limit: 50 });

    return rows.map((row) => row.title).sort();
  };

  beforeAll(async () => {
    authorId = await createProfile('kb-ask-author');
    colleagueId = await createProfile('kb-ask-colleague');
    const organization = await createOrganization({ name: `kb-ask-${suffix}` });
    const otherOrganization = await createOrganization({ name: `kb-ask-other-${suffix}` });
    organizationId = organization.id;
    otherOrganizationId = otherOrganization.id;

    const anyoneSpace = await createSpace(organizationId, 'anyone');
    const membersSpace = await createSpace(organizationId, 'members');
    const teamSpace = await createSpace(organizationId, 'team');
    const otherOrgSpace = await createSpace(otherOrganizationId, 'anyone');

    await createPage({ orgId: organizationId, spaceId: anyoneSpace, title: 'Anyone published', status: 'published' });
    await createPage({ orgId: organizationId, spaceId: anyoneSpace, title: 'Anyone draft', status: 'draft' });
    await createPage({ orgId: organizationId, spaceId: membersSpace, title: 'Members published', status: 'published' });
    await createPage({ orgId: organizationId, spaceId: teamSpace, title: 'Team published', status: 'published' });
    await createPage({ orgId: organizationId, spaceId: teamSpace, title: 'Team draft', status: 'draft' });
    await createPage({
      orgId: organizationId,
      spaceId: teamSpace,
      title: 'Colleague private',
      status: 'published',
      visibility: 'private',
      ownerId: colleagueId
    });
    await createPage({
      orgId: organizationId,
      spaceId: null,
      title: 'Colleague private note',
      status: 'draft',
      visibility: 'private',
      ownerId: colleagueId
    });
    await db.insert(schema.kbPage).values({
      organizationId: otherOrganizationId,
      ownerId: authorId,
      title: 'Long guide',
      slug: `long-guide-${suffix}`,
      plainText: `${filler} Escalations go to the duty manager on call. ${filler}`,
      origin: 'organization',
      visibility: 'team',
      spaceId: otherOrgSpace,
      status: 'published'
    });
    await createPage({ orgId: otherOrganizationId, spaceId: otherOrgSpace, title: 'Other org', status: 'published' });
  });

  afterAll(async () => {
    const orgIds = [organizationId, otherOrganizationId].filter(Boolean);
    await db.delete(schema.kbUnansweredQuestion).where(inArray(schema.kbUnansweredQuestion.organizationId, orgIds));
    await db.delete(schema.kbPage).where(inArray(schema.kbPage.organizationId, orgIds));
    await db.delete(schema.kbSpace).where(inArray(schema.kbSpace.organizationId, orgIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgIds));
    for (const profileId of profileIds) {
      await db.delete(schema.profile).where(eq(schema.profile.id, profileId));
      await db.delete(schema.user).where(eq(schema.user.id, profileId));
    }
  });

  it('gives an anonymous visitor only published pages in Anyone spaces', async () => {
    expect(await titlesFor('anonymous')).toEqual(['Anyone published']);
  });

  it('gives a signed-in member published Anyone and Members pages, never Team pages or drafts', async () => {
    expect(await titlesFor('member')).toEqual(['Anyone published', 'Members published']);
  });

  it('gives the team drafts and team spaces, but not a colleague’s private page', async () => {
    expect(await titlesFor('team', authorId)).toEqual([
      'Anyone draft',
      'Anyone published',
      'Members published',
      'Team draft',
      'Team published'
    ]);
  });

  it('gives the owner their own private pages, including notes outside any space', async () => {
    const titles = await titlesFor('team', colleagueId);

    expect(titles).toContain('Colleague private');
    expect(titles).toContain('Colleague private note');
  });

  it('sends the passage that matches the question from deep inside a long page', async () => {
    const rows = await searchKbPagesForAsk({
      organizationId: otherOrganizationId,
      question: 'who handles escalations?',
      scope: 'anonymous'
    });

    expect(rows[0]?.title).toBe('Long guide');
    expect(rows[0]?.plainText).toContain('Escalations go to the duty manager');
    expect(rows[0]?.plainText.length).toBeLessThan(5000);
  });

  it('never gives a member or visitor a private page, even their own', async () => {
    expect(await titlesFor('member')).not.toContain('Colleague private note');
    expect(await titlesFor('anonymous')).not.toContain('Colleague private note');
  });
});
