import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listPages: vi.fn(),
  getPage: vi.fn(),
  createPage: vi.fn(),
  updatePage: vi.fn(),
  getChrome: vi.fn(),
  setChrome: vi.fn(),
  getChecks: vi.fn(),
  insertBlocks: vi.fn(),
  updateBlock: vi.fn(),
  removeBlock: vi.fn(),
  setTheme: vi.fn()
}));

vi.mock('@api/services/v1/site/pages', () => ({
  listPublicApiSitePagesService: mocks.listPages,
  getPublicApiSitePageService: mocks.getPage,
  createPublicApiSitePageService: mocks.createPage,
  updatePublicApiSitePageService: mocks.updatePage
}));
vi.mock('@api/services/v1/site/chrome', () => ({
  getPublicApiSiteChromeService: mocks.getChrome,
  setPublicApiSiteChromeService: mocks.setChrome
}));
vi.mock('@api/services/v1/site/checks', () => ({ getPublicApiSiteChecksService: mocks.getChecks }));
vi.mock('@api/services/v1/site/blocks', () => ({
  insertPublicApiSiteBlocksService: mocks.insertBlocks,
  updatePublicApiSiteBlockService: mocks.updateBlock,
  removePublicApiSiteBlockService: mocks.removeBlock
}));
vi.mock('@api/services/v1/site/theme', () => ({ setPublicApiSiteThemeService: mocks.setTheme }));

import { buildSiteAgentTools } from '../agent-tools';

const ORG_ID = 'org-1';
const USER_ID = 'user-1';
const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const OPTIONS = { toolCallId: 'call-1', messages: [] };

function schemaOf(tool: { inputSchema?: unknown }) {
  return tool.inputSchema as { safeParse: (value: unknown) => { success: boolean } };
}

describe('buildSiteAgentTools', () => {
  const siteTools = buildSiteAgentTools(ORG_ID, USER_ID);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exposes the draft tools and no publish tool', () => {
    expect(Object.keys(siteTools).sort()).toEqual([
      'create_site_page',
      'get_site_checks',
      'get_site_chrome',
      'get_site_page',
      'insert_site_blocks',
      'list_site_pages',
      'remove_site_block',
      'set_site_chrome',
      'set_site_theme',
      'update_site_block',
      'update_site_page'
    ]);
  });

  it('lists the block catalog in the insert tool description', () => {
    expect(siteTools.insert_site_blocks.description).toContain('hero');
    expect(siteTools.insert_site_blocks.description).toContain('no publish tool');
  });

  it('runs every tool as the signed-in person in their organization', async () => {
    await siteTools.list_site_pages.execute!({}, OPTIONS);
    await siteTools.get_site_page.execute!({ pageId: PAGE_ID }, OPTIONS);
    await siteTools.create_site_page.execute!({ title: 'About', slug: 'about' }, OPTIONS);
    await siteTools.insert_site_blocks.execute!(
      { pageId: PAGE_ID, blocks: [{ type: 'heading', props: {} }], position: { kind: 'section' } },
      OPTIONS
    );
    await siteTools.update_site_block.execute!({ pageId: PAGE_ID, blockId: 'h1', props: { title: 'Hi' } }, OPTIONS);
    await siteTools.remove_site_block.execute!({ pageId: PAGE_ID, blockId: 'h1' }, OPTIONS);
    await siteTools.set_site_theme.execute!({ preset: 'quartz' } as never, OPTIONS);
    await siteTools.update_site_page.execute!({ pageId: PAGE_ID, title: 'About us' }, OPTIONS);
    await siteTools.get_site_chrome.execute!({}, OPTIONS);
    await siteTools.set_site_chrome.execute!({ header: { sticky: false } } as never, OPTIONS);
    await siteTools.get_site_checks.execute!({}, OPTIONS);

    expect(mocks.listPages).toHaveBeenCalledWith(ORG_ID, USER_ID);
    expect(mocks.getPage).toHaveBeenCalledWith(ORG_ID, USER_ID, PAGE_ID);
    expect(mocks.createPage).toHaveBeenCalledWith(ORG_ID, USER_ID, { title: 'About', slug: 'about' });
    expect(mocks.insertBlocks).toHaveBeenCalledWith(ORG_ID, USER_ID, PAGE_ID, {
      blocks: [{ type: 'heading', props: {} }],
      position: { kind: 'section' }
    });
    expect(mocks.updateBlock).toHaveBeenCalledWith(ORG_ID, USER_ID, PAGE_ID, 'h1', { props: { title: 'Hi' } });
    expect(mocks.removeBlock).toHaveBeenCalledWith(ORG_ID, USER_ID, PAGE_ID, 'h1');
    expect(mocks.setTheme).toHaveBeenCalledWith(ORG_ID, USER_ID, expect.objectContaining({ preset: 'quartz' }));
    expect(mocks.updatePage).toHaveBeenCalledWith(ORG_ID, USER_ID, PAGE_ID, { title: 'About us' });
    expect(mocks.getChrome).toHaveBeenCalledWith(ORG_ID, USER_ID);
    expect(mocks.setChrome).toHaveBeenCalledWith(ORG_ID, USER_ID, { header: { sticky: false } });
    expect(mocks.getChecks).toHaveBeenCalledWith(ORG_ID, USER_ID);
  });

  it('does not accept an organization or user id from the model', async () => {
    await siteTools.get_site_page.execute!({ pageId: PAGE_ID, orgId: 'org-2', userId: 'user-2' } as never, OPTIONS);

    expect(mocks.getPage).toHaveBeenCalledWith(ORG_ID, USER_ID, PAGE_ID);
  });

  it('rejects a page id that is not a uuid and an update with nothing to change', async () => {
    expect(schemaOf(siteTools.get_site_page).safeParse({ pageId: 'not-a-uuid' }).success).toBe(false);
    await expect(siteTools.update_site_block.execute!({ pageId: PAGE_ID, blockId: 'h1' }, OPTIONS)).rejects.toThrow();
    expect(mocks.updateBlock).not.toHaveBeenCalled();
  });

  it('rejects a block type outside the catalog', () => {
    expect(
      schemaOf(siteTools.insert_site_blocks).safeParse({ pageId: PAGE_ID, blocks: [{ type: 'script', props: {} }] })
        .success
    ).toBe(false);
  });

  it('rejects a page update with no setting to change', async () => {
    await expect(
      siteTools.update_site_page.execute!({ pageId: PAGE_ID, createRedirect: true }, OPTIONS)
    ).rejects.toThrow();
    expect(mocks.updatePage).not.toHaveBeenCalled();
  });

  it('validates the chrome it replaces and says it replaces everything', () => {
    expect(schemaOf(siteTools.set_site_chrome).safeParse({ header: { items: 'nav' } }).success).toBe(false);
    expect(siteTools.set_site_chrome.description).toContain('get_site_chrome first');
    expect(siteTools.set_site_chrome.description).toContain('no publish tool');
  });
});
