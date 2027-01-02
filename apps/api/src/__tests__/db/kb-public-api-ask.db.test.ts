import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants/roles';
import { generateKbAskAnswer } from '@cio/core/services/agent/kb-ask-answer';
import { recordTokenUsage } from '@cio/core/services/agent/usage';
import { askPublicApiKbService } from '@api/services/v1/kb';

vi.mock('@api/utils/kb-ai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/utils/kb-ai')>()),
  isKbAiEnabled: () => true,
  assertKbAiEnabled: () => undefined
}));
vi.mock('@cio/core/services/agent/kb-ask-answer', () => ({ generateKbAskAnswer: vi.fn() }));
vi.mock('@cio/core/services/agent/usage', () => ({
  enforceTokenBalance: vi.fn(async () => ({ remaining: 1000 })),
  recordTokenUsage: vi.fn(async () => undefined)
}));

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);
const USAGE = { promptTokens: 10, completionTokens: 5, totalTokens: 15 };

describe.skipIf(!shouldRun)('Knowledge Base Ask public API (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const orgA = randomUUID();
  const orgB = randomUUID();
  const userIds: string[] = [];
  const ids: Record<string, string> = {};

  const createProfile = async (label: string) => {
    const email = `${label}-${runId}@kb-ask-api.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${runId}`, email });
    userIds.push(userRow.id);

    return userRow.id;
  };

  const askedTitles = () =>
    vi
      .mocked(generateKbAskAnswer)
      .mock.calls.at(-1)?.[1]
      .map((source) => source.title)
      .sort() ?? [];

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.organization).values([
      { id: orgA, name: `Ask A ${runId}`, siteName: `ask-a-${runId}` },
      { id: orgB, name: `Ask B ${runId}`, siteName: `ask-b-${runId}` }
    ]);

    ids.tutor = await createProfile('tutor');
    ids.student = await createProfile('student');
    ids.outsider = await createProfile('outsider');
    await db.insert(schema.organizationmember).values([
      { organizationId: orgA, profileId: ids.tutor, roleId: ROLE.TUTOR, status: 'ACTIVE' },
      { organizationId: orgA, profileId: ids.student, roleId: ROLE.STUDENT, status: 'ACTIVE' },
      { organizationId: orgB, profileId: ids.outsider, roleId: ROLE.ADMIN, status: 'ACTIVE' }
    ]);

    const [teamSpace] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: orgA, name: 'Team', slug: 'team', visibility: 'team' })
      .returning();
    const [memberSpace] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: orgA, name: 'Members', slug: 'members', visibility: 'members' })
      .returning();
    const [otherSpace] = await db
      .insert(schema.kbSpace)
      .values({ organizationId: orgB, name: 'Other', slug: 'other', visibility: 'anyone' })
      .returning();
    const page = (organizationId: string, ownerId: string, title: string, values: object) => ({
      organizationId,
      ownerId,
      title,
      origin: 'organization' as const,
      plainText: 'Refunds are issued within 14 days of a request.',
      slug: `${title.toLowerCase().replace(/\s+/g, '-')}-${runId}`,
      ...values
    });
    await db.insert(schema.kbPage).values([
      page(orgA, ids.tutor, 'Team refunds draft', { visibility: 'team', spaceId: teamSpace.id, status: 'draft' }),
      page(orgA, ids.tutor, 'Member refunds', { visibility: 'team', spaceId: memberSpace.id, status: 'published' }),
      page(orgA, ids.tutor, 'Tutor private refunds', { visibility: 'private', spaceId: null, status: 'draft' }),
      page(orgB, ids.outsider, 'Other org refunds', {
        visibility: 'team',
        spaceId: otherSpace.id,
        status: 'published'
      })
    ]);
  });

  beforeEach(() => {
    vi.mocked(generateKbAskAnswer).mockReset();
    vi.mocked(generateKbAskAnswer).mockResolvedValue({
      answered: true,
      answer: 'Refunds take 14 days [1].',
      citations: [1],
      usage: USAGE,
      modelName: 'test-model'
    });
    vi.mocked(recordTokenUsage).mockClear();
  });

  afterAll(async () => {
    await db.delete(schema.kbPage).where(inArray(schema.kbPage.organizationId, [orgA, orgB]));
    await db.delete(schema.kbSpace).where(inArray(schema.kbSpace.organizationId, [orgA, orgB]));
    await db.delete(schema.organizationmember).where(inArray(schema.organizationmember.organizationId, [orgA, orgB]));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [orgA, orgB]));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('answers a tutor from team drafts and their own pages, and records usage as kb_ask_team for them', async () => {
    const result = await askPublicApiKbService(orgA, ids.tutor, { question: 'how do refunds work?' });

    expect(result).toMatchObject({ answered: true, answer: 'Refunds take 14 days [1].' });
    expect(result.sources).toHaveLength(1);
    expect(askedTitles()).toEqual(['Member refunds', 'Team refunds draft', 'Tutor private refunds']);
    expect(recordTokenUsage).toHaveBeenCalledWith(orgA, ids.tutor, null, USAGE, 'test-model', 'kb_ask_team');
  });

  it('answers a student only from published pages they can read, never another org or person', async () => {
    await askPublicApiKbService(orgA, ids.student, { question: 'how do refunds work?' });

    expect(askedTitles()).toEqual(['Member refunds']);
    expect(recordTokenUsage).toHaveBeenCalledWith(orgA, ids.student, null, USAGE, 'test-model', 'kb_ask_team');
  });

  it('refuses a key creator who is not a member, before calling the model', async () => {
    await expect(askPublicApiKbService(orgA, ids.outsider, { question: 'how do refunds work?' })).rejects.toMatchObject(
      { statusCode: 403 }
    );
    expect(generateKbAskAnswer).not.toHaveBeenCalled();
    expect(recordTokenUsage).not.toHaveBeenCalled();
  });
});
