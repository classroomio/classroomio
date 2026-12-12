import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  streamText: vi.fn(),
  convertToModelMessages: vi.fn(),
  getProviderConfigForProvider: vi.fn(),
  createModel: vi.fn(),
  enforceTokenBalance: vi.fn(),
  isOrgOnPaidPlan: vi.fn(),
  recordTokenUsage: vi.fn(),
  getOrganizationById: vi.fn(),
  getSiteByOrgId: vi.fn(),
  getSitePageDetail: vi.fn(),
  buildSiteAgentTools: vi.fn()
}));

vi.mock('ai', () => ({
  streamText: mocks.streamText,
  convertToModelMessages: mocks.convertToModelMessages,
  stepCountIs: (count: number) => ({ count })
}));
vi.mock('@cio/ai-assistant', () => ({ AIProvider: { ANTHROPIC: 'anthropic' } }));
vi.mock('@cio/ai-assistant/providers', () => ({
  getProviderConfigForProvider: mocks.getProviderConfigForProvider,
  createModel: mocks.createModel
}));
vi.mock('@cio/core/services/agent/usage', () => ({
  enforceTokenBalance: mocks.enforceTokenBalance,
  isOrgOnPaidPlan: mocks.isOrgOnPaidPlan,
  recordTokenUsage: mocks.recordTokenUsage
}));
vi.mock('@cio/core/services/agent/sanitize-tool-calls', () => ({
  sanitizeDanglingToolCalls: (messages: unknown) => messages
}));
vi.mock('@cio/db/queries/organization', () => ({ getOrganizationById: mocks.getOrganizationById }));
vi.mock('@cio/db/queries/site', () => ({ getSiteByOrgId: mocks.getSiteByOrgId }));
vi.mock('@api/services/site/pages', () => ({ getSitePageDetail: mocks.getSitePageDetail }));
vi.mock('@api/services/site/agent-tools', () => ({ buildSiteAgentTools: mocks.buildSiteAgentTools }));

import { AGENT_MODELS, DEFAULT_PICKER_MODEL_ID, UI_PICKER_MODEL_IDS } from '@cio/utils/agent-models';
import { SITE_BUILDER_AGENT_GUIDE } from '@cio/utils/site-builder';
import {
  buildSiteAssistantContextMessage,
  buildSiteAssistantSystemPrompt,
  streamSiteAssistantChat
} from '../site-assistant';

const ORG_ID = 'org-1';
const USER_ID = 'user-1';
const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const SITE_TOOLS = { list_site_pages: {} };
const PAID_MODEL_ID = UI_PICKER_MODEL_IDS.find((id) => !AGENT_MODELS[id].isFree);

type TStreamOptions = {
  system: string;
  messages: { role: string; content: { text: string }[] }[];
  tools: unknown;
  onFinish: (event: { totalUsage: { inputTokens: number; outputTokens: number } }) => Promise<void>;
};

function streamOptions(): TStreamOptions {
  return mocks.streamText.mock.calls[0][0] as TStreamOptions;
}

describe('site assistant prompt', () => {
  it('teaches the Site Builder guide and keeps request data out of the system prompt', () => {
    const prompt = buildSiteAssistantSystemPrompt();

    expect(prompt).toContain(SITE_BUILDER_AGENT_GUIDE);
    expect(prompt).not.toContain(PAGE_ID);
  });

  it('names the open page so "this page" resolves to it', () => {
    const message = buildSiteAssistantContextMessage({
      organizationName: 'Northpath',
      page: { id: PAGE_ID, kind: 'CUSTOM', slug: 'about', title: 'About us' }
    });

    expect(message).toContain('Northpath');
    expect(message).toContain(`pageId ${PAGE_ID}`);
    expect(message).toContain('/about');
  });

  it('shows the home page path as /', () => {
    const message = buildSiteAssistantContextMessage({
      organizationName: 'Northpath',
      page: { id: PAGE_ID, kind: 'HOME', slug: '', title: 'Home' }
    });

    expect(message).toContain('(HOME, /, pageId');
  });
});

describe('streamSiteAssistantChat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getProviderConfigForProvider.mockReturnValue({ provider: 'anthropic', model: 'base' });
    mocks.getSiteByOrgId.mockResolvedValue({ id: 'site-1' });
    mocks.enforceTokenBalance.mockResolvedValue(undefined);
    mocks.isOrgOnPaidPlan.mockResolvedValue(false);
    mocks.getOrganizationById.mockResolvedValue({ name: 'Northpath' });
    mocks.convertToModelMessages.mockResolvedValue([{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }]);
    mocks.buildSiteAgentTools.mockReturnValue(SITE_TOOLS);
    mocks.streamText.mockReturnValue({ toUIMessageStreamResponse: () => new Response('stream') });
  });

  it('rejects an organization without a site before spending anything', async () => {
    mocks.getSiteByOrgId.mockResolvedValue(undefined);

    await expect(streamSiteAssistantChat(ORG_ID, USER_ID, { messages: [] })).rejects.toMatchObject({
      statusCode: 404
    });
    expect(mocks.streamText).not.toHaveBeenCalled();
  });

  it('rejects a paid model for an organization on the free plan', async () => {
    expect(PAID_MODEL_ID).toBeDefined();

    await expect(
      streamSiteAssistantChat(ORG_ID, USER_ID, { messages: [], model: PAID_MODEL_ID })
    ).rejects.toMatchObject({ statusCode: 403, code: 'UPGRADE_REQUIRED' });
    expect(mocks.streamText).not.toHaveBeenCalled();
  });

  it('stops when the AI allowance is spent', async () => {
    mocks.enforceTokenBalance.mockRejectedValue(new Error('exhausted'));

    await expect(streamSiteAssistantChat(ORG_ID, USER_ID, { messages: [] })).rejects.toThrow('exhausted');
    expect(mocks.streamText).not.toHaveBeenCalled();
  });

  it('binds the site tools to the session user and puts the open page in the first user turn', async () => {
    mocks.getSitePageDetail.mockResolvedValue({ id: PAGE_ID, kind: 'CUSTOM', slug: 'about', title: 'About us' });

    await streamSiteAssistantChat(ORG_ID, USER_ID, { messages: [], context: { pageId: PAGE_ID } });

    expect(mocks.getSitePageDetail).toHaveBeenCalledWith(ORG_ID, PAGE_ID);
    expect(mocks.buildSiteAgentTools).toHaveBeenCalledWith(ORG_ID, USER_ID);
    expect(streamOptions().tools).toBe(SITE_TOOLS);
    expect(streamOptions().messages[0].content[0].text).toContain(`pageId ${PAGE_ID}`);
    expect(streamOptions().messages[1].content[0].text).toBe('Hi');
  });

  it('charges the organization for the turn without a course', async () => {
    await streamSiteAssistantChat(ORG_ID, USER_ID, { messages: [], model: DEFAULT_PICKER_MODEL_ID });
    await streamOptions().onFinish({ totalUsage: { inputTokens: 120, outputTokens: 30 } });

    expect(mocks.recordTokenUsage).toHaveBeenCalledWith(
      ORG_ID,
      USER_ID,
      '00000000-0000-0000-0000-000000000000',
      { promptTokens: 120, completionTokens: 30, totalTokens: 150 },
      AGENT_MODELS[DEFAULT_PICKER_MODEL_ID].backendModelId
    );
  });
});
