import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClassroomIoApiClient } from '../src/api-client';
import { registerLandingPageTools } from '../src/tools/landing-page';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const PATH_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_PATH_ID = '33333333-3333-4333-8333-333333333333';
const WRITE_IDEMPOTENT = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };

type RegisteredTool = {
  description: string;
  annotations: Record<string, unknown>;
  handler: (args: Record<string, unknown>) => Promise<{ content: Array<{ type: string; text?: string }> }>;
};

function registerTools() {
  const tools = new Map<string, RegisteredTool>();
  const server = {
    tool: (
      name: string,
      description: string,
      _shape: unknown,
      annotations: Record<string, unknown>,
      handler: RegisteredTool['handler']
    ) => {
      tools.set(name, { description, annotations, handler });
    }
  };
  const apiClient = new ClassroomIoApiClient({
    CLASSROOMIO_API_URL: 'https://api.test',
    CLASSROOMIO_API_KEY: 'key-1',
    CLASSROOMIO_USER_AGENT: 'test'
  } as never);

  registerLandingPageTools(server as never, apiClient);

  return tools;
}

describe('landing page tools', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockImplementation(
      async () =>
        new Response(JSON.stringify({ success: true, data: {} }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('registers the landing page tools as idempotent writes', () => {
    const tools = registerTools();

    expect(Object.fromEntries([...tools].map(([name, tool]) => [name, tool.annotations]))).toEqual({
      set_featured_courses: WRITE_IDEMPOTENT,
      set_featured_learning_paths: WRITE_IDEMPOTENT,
      set_landing_page_hero_video: WRITE_IDEMPOTENT,
      set_landing_page_help_site_link: WRITE_IDEMPOTENT
    });
    for (const [name, tool] of tools) {
      expect(tool.description, name).toMatch(/API key creator must be an org admin/);
    }
  });

  it.each([
    ['set_featured_courses', { courseIds: [COURSE_ID] }, 'featured-courses'],
    ['set_featured_learning_paths', { learningPathIds: [OTHER_PATH_ID, PATH_ID] }, 'featured-learning-paths'],
    ['set_landing_page_hero_video', { video: { url: 'https://vimeo.com/76979871' } }, 'hero-video'],
    ['set_landing_page_hero_video', { video: { assetId: PATH_ID } }, 'hero-video'],
    ['set_landing_page_hero_video', { video: null }, 'hero-video'],
    ['set_landing_page_help_site_link', { enabled: false, label: 'Support' }, 'help-site-link']
  ])('%s sends PUT /organization/landing-page/%s with its arguments', async (tool, args, segment) => {
    const tools = registerTools();

    await tools.get(tool)!.handler(args);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [URL | string, RequestInit];
    expect(new URL(String(url)).pathname).toBe(`/public-api/v1/organization/landing-page/${segment}`);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(String(init.body))).toEqual(args);
  });

  it.each([
    [
      'more than four ids',
      { learningPathIds: Array.from({ length: 5 }, (_, i) => `0000000${i}-0000-4000-8000-000000000000`) }
    ],
    ['duplicate ids', { learningPathIds: [PATH_ID, PATH_ID] }],
    ['a non-uuid id', { learningPathIds: ['nope'] }]
  ])('set_featured_learning_paths rejects %s before any request', async (_label, args) => {
    const tools = registerTools();

    await expect(tools.get('set_featured_learning_paths')!.handler(args)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['a javascript: link', { video: { url: 'javascript:alert(1)' } }],
    ['a non-uuid asset id', { video: { assetId: 'nope' } }],
    ['a missing video', {}]
  ])('set_landing_page_hero_video rejects %s before any request', async (_label, args) => {
    const tools = registerTools();

    await expect(tools.get('set_landing_page_hero_video')!.handler(args)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing enabled flag', { label: 'Support' }],
    ['a label over 60 characters', { enabled: true, label: 'x'.repeat(61) }]
  ])('set_landing_page_help_site_link rejects %s before any request', async (_label, args) => {
    const tools = registerTools();

    await expect(tools.get('set_landing_page_help_site_link')!.handler(args)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
