import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants/roles';
import type { KbAskCandidate } from '@cio/db/queries/kb';

const mocks = vi.hoisted(() => ({
  searchKbPagesForAsk: vi.fn(),
  insertKbUnansweredQuestion: vi.fn(),
  generateKbAskAnswer: vi.fn(),
  enforceTokenBalance: vi.fn(),
  recordTokenUsage: vi.fn(),
  getOrganizationIdBySiteName: vi.fn(),
  getOrganizationById: vi.fn(),
  env: { KB_AI_ENABLED: 'true' } as Record<string, string | undefined>
}));

vi.mock('@cio/core/config/env', async (importOriginal) => {
  const original = await importOriginal<typeof import('@cio/core/config/env')>();

  return { ...original, env: Object.assign(mocks.env, { ...original.env, KB_AI_ENABLED: 'true' }) };
});

vi.mock('@cio/db/queries/kb', async (importOriginal) => {
  const original = await importOriginal<typeof import('@cio/db/queries/kb')>();

  return {
    ...original,
    searchKbPagesForAsk: mocks.searchKbPagesForAsk,
    insertKbUnansweredQuestion: mocks.insertKbUnansweredQuestion
  };
});

vi.mock('@cio/db/queries/kb/public-kb-page', async (importOriginal) => {
  const original = await importOriginal<typeof import('@cio/db/queries/kb/public-kb-page')>();

  return { ...original, getOrganizationIdBySiteName: mocks.getOrganizationIdBySiteName };
});

vi.mock('@cio/db/queries/organization', async (importOriginal) => {
  const original = await importOriginal<typeof import('@cio/db/queries/organization')>();

  return { ...original, getOrganizationById: mocks.getOrganizationById };
});

vi.mock('@cio/core/services/agent/kb-ask-answer', () => ({
  generateKbAskAnswer: mocks.generateKbAskAnswer
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  enforceTokenBalance: mocks.enforceTokenBalance,
  recordTokenUsage: mocks.recordTokenUsage
}));

const { askKbService, askKbSiteService, resolveKbAskCitations } = await import('@api/services/kb/ask');

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

function candidate(id: string, overrides: Partial<KbAskCandidate> = {}): KbAskCandidate {
  return {
    id,
    title: `Page ${id}`,
    slug: `page-${id}`,
    icon: null,
    spaceName: 'Help center',
    status: 'published',
    plainText: `Text of ${id}`,
    ...overrides
  };
}

function modelAnswer(answer: string, citations: number[], answered = true) {
  return {
    answered,
    answer,
    citations,
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
    modelName: 'test'
  };
}

function siteWith(features: Record<string, unknown> | undefined, supportUrl: string | null = null) {
  return { id: ORG_ID, settings: { kb: { site: { features, home: { supportUrl } } } } };
}

describe('resolveKbAskCitations', () => {
  it('renumbers citations in order of first use', () => {
    const result = resolveKbAskCitations('Claim one [3]. Claim two [1]. Again [3].', [3, 1], 4);

    expect(result.text).toBe('Claim one [1]. Claim two [2]. Again [1].');
    expect(result.sourceIndexes).toEqual([2, 0]);
  });

  it('drops citations that point at no given page', () => {
    const result = resolveKbAskCitations('Real [1]. Made up [7].', [1, 7], 2);

    expect(result.text).toBe('Real [1]. Made up.');
    expect(result.sourceIndexes).toEqual([0]);
  });

  it('falls back to the citation list when the text has no markers', () => {
    const result = resolveKbAskCitations('Plain answer.', [2, 9], 2);

    expect(result.sourceIndexes).toEqual([1]);
  });
});

describe('askKbService (team app)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.env.KB_AI_ENABLED = 'true';
  });

  it('searches as the team, including drafts, for admins and tutors', async () => {
    mocks.searchKbPagesForAsk.mockResolvedValue([candidate('a', { status: 'draft', spaceName: 'Engineering' })]);
    mocks.generateKbAskAnswer.mockResolvedValue(modelAnswer('Do it this way [1].', [1]));

    const result = await askKbService(ORG_ID, USER_ID, ROLE.TUTOR, 'how do I deploy?');

    expect(mocks.searchKbPagesForAsk).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: ORG_ID, scope: 'team', ownerId: USER_ID })
    );
    expect(result.answered).toBe(true);
    expect(result.sources).toEqual([expect.objectContaining({ id: 'a', isDraft: true })]);
    expect(mocks.enforceTokenBalance).toHaveBeenCalledWith(ORG_ID);
  });

  it('records the answer against the asker with no course, as team Ask usage', async () => {
    mocks.searchKbPagesForAsk.mockResolvedValue([candidate('a')]);
    mocks.generateKbAskAnswer.mockResolvedValue(modelAnswer('Do it this way [1].', [1]));

    await askKbService(ORG_ID, USER_ID, ROLE.ADMIN, 'how do I deploy?');

    expect(mocks.recordTokenUsage).toHaveBeenCalledWith(
      ORG_ID,
      USER_ID,
      null,
      { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      'test',
      'kb_ask_team'
    );
  });

  it('records usage even when the model finds no answer', async () => {
    mocks.searchKbPagesForAsk.mockResolvedValue([candidate('a')]);
    mocks.generateKbAskAnswer.mockResolvedValue(modelAnswer('', [], false));

    await askKbService(ORG_ID, USER_ID, ROLE.ADMIN, 'what is our parking policy?');

    expect(mocks.recordTokenUsage).toHaveBeenCalledOnce();
  });

  it('searches as a member for students in the app', async () => {
    mocks.searchKbPagesForAsk.mockResolvedValue([]);

    await askKbService(ORG_ID, USER_ID, ROLE.STUDENT, 'where is the syllabus?');

    expect(mocks.searchKbPagesForAsk).toHaveBeenCalledWith(expect.objectContaining({ scope: 'member' }));
  });

  it('returns the closest pages and logs the question when the model finds no answer', async () => {
    mocks.searchKbPagesForAsk.mockResolvedValue([candidate('a'), candidate('b'), candidate('c'), candidate('d')]);
    mocks.generateKbAskAnswer.mockResolvedValue(modelAnswer('', [], false));

    const result = await askKbService(ORG_ID, USER_ID, ROLE.ADMIN, 'what is our parking policy?');

    expect(result.answered).toBe(false);
    expect(result.answer).toBeNull();
    expect(result.closestPages.map((page) => page.id)).toEqual(['a', 'b', 'c']);
    expect(mocks.insertKbUnansweredQuestion).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      question: 'what is our parking policy?',
      readerScope: 'team',
      askedBy: USER_ID
    });
  });

  it('treats an answer whose citations are all invalid as unanswered', async () => {
    mocks.searchKbPagesForAsk.mockResolvedValue([candidate('a')]);
    mocks.generateKbAskAnswer.mockResolvedValue(modelAnswer('Trust me [4].', [4]));

    const result = await askKbService(ORG_ID, USER_ID, ROLE.ADMIN, 'is this cited?');

    expect(result.answered).toBe(false);
    expect(mocks.insertKbUnansweredQuestion).toHaveBeenCalledOnce();
  });

  it('skips the model and logs the question when no page matches', async () => {
    mocks.searchKbPagesForAsk.mockResolvedValue([]);

    const result = await askKbService(ORG_ID, USER_ID, ROLE.ADMIN, 'anything at all?');

    expect(result.answered).toBe(false);
    expect(mocks.generateKbAskAnswer).not.toHaveBeenCalled();
    expect(mocks.recordTokenUsage).not.toHaveBeenCalled();
    expect(mocks.insertKbUnansweredQuestion).toHaveBeenCalledOnce();
  });
});

describe('askKbSiteService (help site)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationIdBySiteName.mockResolvedValue(ORG_ID);
    mocks.env.KB_AI_ENABLED = 'true';
  });

  it('searches an anonymous visitor as anonymous, so only published Anyone pages can be cited', async () => {
    mocks.getOrganizationById.mockResolvedValue(siteWith({ askAi: true }));
    mocks.searchKbPagesForAsk.mockResolvedValue([candidate('public')]);
    mocks.generateKbAskAnswer.mockResolvedValue(modelAnswer('Yes [1].', [1]));

    const result = await askKbSiteService('acme', 'can I get a refund?', {}, null);

    expect(mocks.searchKbPagesForAsk).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: ORG_ID, scope: 'anonymous', ownerId: null })
    );
    expect(result.sources.map((page) => page.id)).toEqual(['public']);
    expect(mocks.recordTokenUsage).toHaveBeenCalledWith(ORG_ID, null, null, expect.anything(), 'test', 'kb_ask_public');
  });

  it('records a signed-in member as public Ask usage with no user', async () => {
    mocks.getOrganizationById.mockResolvedValue(siteWith({ askAi: true }));
    mocks.searchKbPagesForAsk.mockResolvedValue([candidate('members')]);
    mocks.generateKbAskAnswer.mockResolvedValue(modelAnswer('Yes [1].', [1]));

    await askKbSiteService('acme', 'when are office hours?', { [ORG_ID]: ROLE.STUDENT }, USER_ID);

    expect(mocks.recordTokenUsage).toHaveBeenCalledWith(ORG_ID, null, null, expect.anything(), 'test', 'kb_ask_public');
  });

  it('searches a signed-in team member as a member on the help site, never as the team', async () => {
    mocks.getOrganizationById.mockResolvedValue(siteWith({ askAi: true }));
    mocks.searchKbPagesForAsk.mockResolvedValue([]);

    await askKbSiteService('acme', 'where are the docs?', { [ORG_ID]: ROLE.ADMIN }, USER_ID);

    expect(mocks.searchKbPagesForAsk).toHaveBeenCalledWith(expect.objectContaining({ scope: 'member', ownerId: null }));
  });

  it('treats a signed-in user of another organization as anonymous', async () => {
    mocks.getOrganizationById.mockResolvedValue(siteWith({ askAi: true }));
    mocks.searchKbPagesForAsk.mockResolvedValue([]);

    await askKbSiteService('acme', 'where are the docs?', { 'other-org': ROLE.ADMIN }, USER_ID);

    expect(mocks.searchKbPagesForAsk).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'anonymous', ownerId: null })
    );
  });

  it('returns the support link and no closest pages when nothing answers', async () => {
    mocks.getOrganizationById.mockResolvedValue(siteWith({ askAi: true }, 'mailto:help@acme.test'));
    mocks.searchKbPagesForAsk.mockResolvedValue([candidate('a')]);
    mocks.generateKbAskAnswer.mockResolvedValue(modelAnswer('', [], false));

    const result = await askKbSiteService('acme', 'do you ship to Mars?', {}, null);

    expect(result).toMatchObject({ answered: false, closestPages: [], supportUrl: 'mailto:help@acme.test' });
    expect(mocks.insertKbUnansweredQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ readerScope: 'anonymous', askedBy: null })
    );
  });

  it('refuses when the help site has Ask AI off', async () => {
    mocks.getOrganizationById.mockResolvedValue(siteWith(undefined));

    await expect(askKbSiteService('acme', 'hello there?', {}, null)).rejects.toMatchObject({
      code: 'KB_ASK_DISABLED'
    });
    expect(mocks.searchKbPagesForAsk).not.toHaveBeenCalled();
  });

  it('refuses an unknown site', async () => {
    mocks.getOrganizationIdBySiteName.mockResolvedValue(null);

    await expect(askKbSiteService('nope', 'hello there?', {}, null)).rejects.toMatchObject({ code: 'ORG_NOT_FOUND' });
  });

  it('stops when the organization has no AI budget left', async () => {
    mocks.getOrganizationById.mockResolvedValue(siteWith({ askAi: true }));
    mocks.enforceTokenBalance.mockRejectedValueOnce(
      Object.assign(new Error('Token limit reached'), { code: 'TOKEN_LIMIT_REACHED' })
    );

    await expect(askKbSiteService('acme', 'hello there?', {}, null)).rejects.toMatchObject({
      code: 'TOKEN_LIMIT_REACHED'
    });
    expect(mocks.generateKbAskAnswer).not.toHaveBeenCalled();
  });
});

describe('Ask with KB_AI_ENABLED off', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationIdBySiteName.mockResolvedValue(ORG_ID);
    mocks.getOrganizationById.mockResolvedValue(siteWith({ askAi: true }));
    mocks.env.KB_AI_ENABLED = undefined;
  });

  function expectNothingRan() {
    expect(mocks.getOrganizationIdBySiteName).not.toHaveBeenCalled();
    expect(mocks.enforceTokenBalance).not.toHaveBeenCalled();
    expect(mocks.searchKbPagesForAsk).not.toHaveBeenCalled();
    expect(mocks.generateKbAskAnswer).not.toHaveBeenCalled();
    expect(mocks.recordTokenUsage).not.toHaveBeenCalled();
    expect(mocks.insertKbUnansweredQuestion).not.toHaveBeenCalled();
  }

  it('refuses an anonymous help-site visitor before the budget check or any model call', async () => {
    await expect(askKbSiteService('acme', 'can I get a refund?', {}, null)).rejects.toMatchObject({
      code: 'KB_AI_DISABLED',
      statusCode: 403
    });
    expectNothingRan();
  });

  it('refuses a signed-in member on the help site', async () => {
    await expect(
      askKbSiteService('acme', 'when are office hours?', { [ORG_ID]: ROLE.STUDENT }, USER_ID)
    ).rejects.toMatchObject({ code: 'KB_AI_DISABLED', statusCode: 403 });
    expectNothingRan();
  });

  it('refuses an admin in the Knowledge Base app and for API keys', async () => {
    await expect(askKbService(ORG_ID, USER_ID, ROLE.ADMIN, 'how do refunds work?')).rejects.toMatchObject({
      code: 'KB_AI_DISABLED',
      statusCode: 403
    });
    expectNothingRan();
  });

  it('refuses any value other than "true"', async () => {
    mocks.env.KB_AI_ENABLED = 'TRUE';

    await expect(askKbService(ORG_ID, USER_ID, ROLE.ADMIN, 'how do refunds work?')).rejects.toMatchObject({
      code: 'KB_AI_DISABLED'
    });
  });
});
