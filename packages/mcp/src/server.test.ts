import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';

import { ORG_ANALYTICS_TOOLS } from '@cio/utils/constants/analytics-pages';
import { SITE_BUILDER_AGENT_GUIDE } from '@cio/utils/site-builder';
import { SITE_BLOCK_TYPES } from '@cio/utils/validation/site';
import { ClassroomIoApiClient } from './api-client';
import { createMcpServer } from './server';

async function connect(options: { includeLocalFileTools: boolean }, fetchImpl?: typeof fetch) {
  const apiClient = new ClassroomIoApiClient(
    {
      CLASSROOMIO_API_URL: 'https://api.example.com',
      CLASSROOMIO_API_KEY: 'cio_mcp_test',
      CLASSROOMIO_USER_AGENT: 'test'
    },
    fetchImpl ? { fetch: fetchImpl } : undefined
  );
  const server = createMcpServer(apiClient, options);
  const client = new Client({ name: 'test', version: '1' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  return client;
}

describe('createMcpServer', () => {
  it('marks set_audience_status as destructive and requires confirm', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();
    const tool = tools.find((candidate) => candidate.name === 'set_audience_status');

    expect(tool?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(tool?.inputSchema.required).toContain('confirm');
  });

  it('returns an API failure as a tool error with its code and status', async () => {
    const refuse = async () =>
      new Response(JSON.stringify({ success: false, error: 'Student limit reached', code: 'UPGRADE_REQUIRED' }), {
        status: 403
      });
    const client = await connect({ includeLocalFileTools: false }, refuse);

    const result = await client.callTool({
      name: 'set_audience_status',
      arguments: { action: 'unarchive', memberIds: [1], confirm: true }
    });

    expect(result.isError).toBe(true);
    expect(JSON.parse((result.content as { text: string }[])[0]!.text)).toEqual({
      error: 'Student limit reached',
      code: 'UPGRADE_REQUIRED',
      status: 403
    });
  });

  it('registers the local file tools for a local stdio process', async () => {
    const client = await connect({ includeLocalFileTools: true });
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name);

    expect(names).toContain('upload_video');
    expect(names).toContain('upload_document');
    expect(names).toContain('list_team_members');
  });

  it('omits tools that read the server filesystem for remote use', async () => {
    const client = await connect({ includeLocalFileTools: false });
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name);

    expect(names).not.toContain('upload_video');
    expect(names).not.toContain('upload_document');
    expect(names).toContain('list_team_members');
  });

  it('serves create_image_upload remotely and posts the request to the image upload endpoint', async () => {
    const requests: { url: string; body: unknown }[] = [];
    const reserve = async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), body: JSON.parse(String(init?.body)) });
      const data = {
        url: 'https://media.example.com/a.png',
        uploadUrl: 'https://s/x',
        expiresAt: '2026-11-26T00:00:00Z'
      };

      return new Response(JSON.stringify({ success: true, data }), { status: 201 });
    };
    const client = await connect({ includeLocalFileTools: false }, reserve as typeof fetch);
    const args = { purpose: 'cover', fileName: 'banner.png', mimeType: 'image/png', byteSize: 1024 };

    const result = await client.callTool({ name: 'create_image_upload', arguments: args });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([{ url: 'https://api.example.com/public-api/v1/assets/images', body: args }]);
    expect(JSON.parse((result.content as { text: string }[])[0]!.text)).toMatchObject({
      url: 'https://media.example.com/a.png'
    });
  });

  it('exposes the same tools apart from the local file tools', async () => {
    const local = (await (await connect({ includeLocalFileTools: true })).listTools()).tools.map((tool) => tool.name);
    const remote = (await (await connect({ includeLocalFileTools: false })).listTools()).tools.map((tool) => tool.name);

    expect(local.filter((name) => !remote.includes(name))).toEqual([
      'upload_video',
      'upload_scorm_package',
      'upload_document'
    ]);
  });

  it('sends the course access instructions when a client connects', async () => {
    const client = await connect({ includeLocalFileTools: false });
    const instructions = client.getInstructions() ?? '';

    expect(instructions).toContain('update_course_settings');
    expect(instructions).toContain('set_course_content_released');
    expect(instructions).toContain('sequential');
  });

  it('sends the Site Builder guide when a client connects', async () => {
    const client = await connect({ includeLocalFileTools: false });
    const instructions = client.getInstructions() ?? '';

    expect(instructions).toContain('Building an organization');
    expect(instructions).toContain('working copy');
    expect(instructions).toContain('insert_site_blocks');
  });

  it('names only Site Builder tools that the server registers', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();
    const names = new Set(tools.map((tool) => tool.name));
    const guideTools =
      SITE_BUILDER_AGENT_GUIDE.match(/\b(?:list|get|create|insert|update|remove|set)_site_[a-z_]+/g) ?? [];

    expect(guideTools.length).toBeGreaterThan(0);
    expect(guideTools.filter((name) => !names.has(name))).toEqual([]);
  });

  it('registers the release tool under its new name only', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();
    const names = tools.map((tool) => tool.name);

    expect(names).toContain('set_course_content_released');
    expect(names).not.toContain('set_course_content_unlocked');
  });

  it('sends update_course_settings as a PATCH of only the given settings', async () => {
    const requests: { url: string; method?: string; body: unknown }[] = [];
    const respond = async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      requests.push({ url: String(input), method: init?.method, body });
      const data = {
        progressionMode: 'sequential',
        allowSelfEnrollment: true,
        allowMarkdownExport: false,
        commentsEnabled: true
      };

      return new Response(JSON.stringify({ success: true, data }), { status: 200 });
    };
    const client = await connect({ includeLocalFileTools: false }, respond as typeof fetch);
    const courseId = '3f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e11';

    const result = await client.callTool({
      name: 'update_course_settings',
      arguments: { courseId, progressionMode: 'sequential' }
    });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([
      {
        url: `https://api.example.com/public-api/v1/courses/${courseId}/settings`,
        method: 'PATCH',
        body: { progressionMode: 'sequential' }
      }
    ]);
  });

  it.each([
    ['list_org_courses', true, false],
    ['get_course_structure', true, false],
    ['get_course_settings', true, false],
    ['update_course_settings', false, false],
    ['update_course_landing_page', false, false],
    ['update_lesson', false, true],
    ['create_course', false, false],
    ['publish_course', false, false],
    ['unpublish_course', false, true],
    ['set_course_private', false, false],
    ['tag_courses', false, true]
  ])('annotates %s as readOnly=%s, destructive=%s', async (name, readOnlyHint, destructiveHint) => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();

    expect(tools.find((tool) => tool.name === name)?.annotations).toMatchObject({ readOnlyHint, destructiveHint });
  });

  it.each([{ includeLocalFileTools: true }, { includeLocalFileTools: false }])(
    'registers the analytics tools in %s mode',
    async (options) => {
      const client = await connect(options);
      const { tools } = await client.listTools();
      const names = tools.map((tool) => tool.name);

      expect(names).toEqual(
        expect.arrayContaining([
          ORG_ANALYTICS_TOOLS.snapshot,
          ORG_ANALYTICS_TOOLS.students,
          ORG_ANALYTICS_TOOLS.catalog,
          ORG_ANALYTICS_TOOLS.query,
          'get_course_analytics',
          'list_course_analytics_students',
          'get_cohort_analytics',
          'list_cohort_analytics_students',
          'get_marketing_analytics',
          'get_course_marketing_analytics',
          'get_compliance_analytics',
          'list_compliance_students',
          'get_org_overview',
          'get_student_analytics',
          'remind_overdue_cohort_goals'
        ])
      );
    }
  );
});

describe('course tools', () => {
  it('has no draft tools and only publish_course publishes', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();
    const names = tools.map((tool) => tool.name);

    expect(names.filter((name) => name.includes('draft'))).toEqual([]);
    expect(names.filter((name) => name.includes('publish'))).toEqual(['publish_course', 'unpublish_course']);
    for (const tool of tools) {
      expect(tool.description?.toLowerCase()).not.toContain('draft');
    }
  });

  it('titles lesson tools and marks them as direct course writes', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();
    const createLesson = tools.find((tool) => tool.name === 'create_lesson');
    const updateLesson = tools.find((tool) => tool.name === 'update_lesson');

    expect(createLesson?.annotations).toMatchObject({
      title: 'Create lesson',
      readOnlyHint: false,
      destructiveHint: false
    });
    expect(createLesson?.description).toContain('directly in the selected course');
    expect(updateLesson?.annotations).toMatchObject({
      title: 'Update lesson',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true
    });
    expect(updateLesson?.description).toContain('directly in the selected course');
  });

  it('does not mark the landing page tool as idempotent, since banner generation picks a random image', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();

    expect(tools.find((tool) => tool.name === 'update_course_landing_page')?.annotations).toMatchObject({
      idempotentHint: false
    });
  });

  it('tells the agent which link to hand the user and that images may be Unsplash URLs', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();
    const createCourse = tools.find((tool) => tool.name === 'create_course');
    const publishCourse = tools.find((tool) => tool.name === 'publish_course');

    expect(createCourse?.description).toContain('appUrl');
    expect(createCourse?.description).toContain('landingPageUrl');
    expect(createCourse?.description).toContain('Unsplash photo URLs');
    expect(publishCourse?.description).toContain('landingPageUrl');
    expect(Object.keys(createCourse?.inputSchema.properties ?? {})).toEqual(
      expect.arrayContaining(['title', 'description', 'type', 'compliance', 'bannerImageUrl', 'bannerImageQuery'])
    );
  });
});

describe('ClassroomIoApiClient transport', () => {
  it('sends requests through the injected fetch with the extra headers', async () => {
    const requests: Request[] = [];
    const apiClient = new ClassroomIoApiClient(
      {
        CLASSROOMIO_API_URL: 'https://api.example.com',
        CLASSROOMIO_API_KEY: 'token-1',
        CLASSROOMIO_USER_AGENT: 'agent'
      },
      {
        fetch: async (input, init) => {
          requests.push(new Request(input, init));

          return new Response(JSON.stringify({ success: true, data: [], pagination: {} }));
        },
        headers: { 'cf-connecting-ip': '203.0.113.7' }
      }
    );

    await apiClient.listTeamMembers({});

    expect(requests).toHaveLength(1);
    expect(requests[0]!.headers.get('authorization')).toBe('Bearer token-1');
    expect(requests[0]!.headers.get('cf-connecting-ip')).toBe('203.0.113.7');
  });

  it.each(['学习助手', 'Claude 🤖', '100% client'])('sends the client name %s as a header-safe value', async (name) => {
    const requests: Request[] = [];
    const apiClient = new ClassroomIoApiClient(
      {
        CLASSROOMIO_API_URL: 'https://api.example.com',
        CLASSROOMIO_API_KEY: 'token-1',
        CLASSROOMIO_USER_AGENT: 'agent'
      },
      {
        fetch: async (input, init) => {
          requests.push(new Request(input, init));

          return new Response(JSON.stringify({ success: true, data: [], pagination: {} }));
        }
      }
    );
    apiClient.setClientName(name);

    await apiClient.listTeamMembers({});

    expect(decodeURIComponent(requests[0]!.headers.get('x-mcp-client-name')!)).toBe(name);
  });

  it('cuts a very long client name before sending it', async () => {
    const requests: Request[] = [];
    const apiClient = new ClassroomIoApiClient(
      {
        CLASSROOMIO_API_URL: 'https://api.example.com',
        CLASSROOMIO_API_KEY: 'token-1',
        CLASSROOMIO_USER_AGENT: 'agent'
      },
      {
        fetch: async (input, init) => {
          requests.push(new Request(input, init));

          return new Response(JSON.stringify({ success: true, data: [], pagination: {} }));
        }
      }
    );
    apiClient.setClientName('x'.repeat(500));

    await apiClient.listTeamMembers({});

    expect(requests[0]!.headers.get('x-mcp-client-name')).toHaveLength(80);
  });

  it('lists courses through the public API and keeps the pagination', async () => {
    const requests: Request[] = [];
    const pagination = { page: 2, limit: 20, total: 21, totalPages: 2 };
    const apiClient = new ClassroomIoApiClient(
      {
        CLASSROOMIO_API_URL: 'https://api.example.com',
        CLASSROOMIO_API_KEY: 'token-1',
        CLASSROOMIO_USER_AGENT: 'agent'
      },
      {
        fetch: async (input, init) => {
          requests.push(new Request(input, init));

          return new Response(JSON.stringify({ success: true, data: [{ id: 'course-1' }], pagination }));
        }
      }
    );

    const result = await apiClient.listOrganizationCourses({ page: 2, search: 'safety', pricing: 'paid' });

    expect(new URL(requests[0]!.url).pathname).toBe('/public-api/v1/courses');
    expect(new URL(requests[0]!.url).searchParams.get('search')).toBe('safety');
    expect(new URL(requests[0]!.url).searchParams.get('pricing')).toBe('paid');
    expect(result).toEqual({ data: [{ id: 'course-1' }], pagination });
  });
});

describe('site tools', () => {
  const PAGE_ID = '11111111-1111-4111-8111-111111111111';
  const SITE_TOOLS = [
    'list_site_pages',
    'get_site_page',
    'create_site_page',
    'insert_site_blocks',
    'update_site_block',
    'remove_site_block',
    'set_site_theme',
    'update_site_page',
    'get_site_chrome',
    'set_site_chrome',
    'get_site_checks'
  ];

  async function connectRecording(data: unknown = {}) {
    const requests: { method: string; path: string; body: unknown }[] = [];
    const client = await connect({ includeLocalFileTools: false }, async (input, init) => {
      const request = new Request(input, init);

      requests.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: init?.body ? JSON.parse(String(init.body)) : undefined
      });

      return new Response(JSON.stringify({ success: true, data }));
    });

    return { client, requests };
  }

  const callText = async (client: Awaited<ReturnType<typeof connect>>, name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };

  it('registers the site tools with read, create, update and destructive annotations', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();
    const annotations = Object.fromEntries(
      SITE_TOOLS.map((name) => [name, tools.find((tool) => tool.name === name)?.annotations])
    );

    expect(Object.values(annotations).every(Boolean)).toBe(true);
    expect(annotations.list_site_pages).toMatchObject({ readOnlyHint: true });
    expect(annotations.get_site_page).toMatchObject({ readOnlyHint: true });
    expect(annotations.create_site_page).toMatchObject({ readOnlyHint: false, idempotentHint: false });
    expect(annotations.insert_site_blocks).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(annotations.update_site_block).toMatchObject({ readOnlyHint: false, idempotentHint: true });
    expect(annotations.remove_site_block).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(annotations.set_site_theme).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(annotations.update_site_page).toMatchObject({ readOnlyHint: false, idempotentHint: true });
    expect(annotations.get_site_chrome).toMatchObject({ readOnlyHint: true });
    expect(annotations.set_site_chrome).toMatchObject({ readOnlyHint: false, idempotentHint: true });
    expect(annotations.get_site_checks).toMatchObject({ readOnlyHint: true });
  });

  it('tells the agent to read the chrome before replacing it', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();

    expect(tools.find((tool) => tool.name === 'set_site_chrome')?.description).toContain(
      'read it with get_site_chrome first'
    );
  });

  it('teaches every block type and its props from the registry in insert_site_blocks', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();
    const description = tools.find((tool) => tool.name === 'insert_site_blocks')?.description ?? '';

    for (const type of SITE_BLOCK_TYPES) expect(description).toContain(`\n${type} (`);

    expect(description).toContain('variants: split|centered|image');
    expect(description).toContain('Link = {kind: page|course|post|url|anchor|email|tel');
    expect(description).toContain('paid plan');
  });

  it('says changes stay unpublished and offers no publish tool', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();

    for (const name of [
      'insert_site_blocks',
      'update_site_block',
      'remove_site_block',
      'set_site_theme',
      'update_site_page',
      'set_site_chrome'
    ]) {
      expect(tools.find((tool) => tool.name === name)?.description).toContain('go live only when a person publishes');
    }

    expect(tools.map((tool) => tool.name).filter((name) => name.includes('site') && name.includes('publish'))).toEqual(
      []
    );
  });

  it('types the block type as an enum and the position as a discriminated union', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();
    const insert = tools.find((tool) => tool.name === 'insert_site_blocks')!;
    const properties = insert.inputSchema.properties as Record<
      string,
      { items?: { properties?: Record<string, { enum?: string[] }> } }
    >;

    expect(insert.inputSchema.required).toEqual(expect.arrayContaining(['pageId', 'blocks']));
    expect(properties.blocks?.items?.properties?.type?.enum).toEqual(SITE_BLOCK_TYPES);
  });

  it.each([
    ['list_site_pages', {}, 'GET', '/public-api/v1/site/pages', undefined],
    ['get_site_page', { pageId: PAGE_ID }, 'GET', `/public-api/v1/site/pages/${PAGE_ID}`, undefined],
    [
      'create_site_page',
      { title: 'About', slug: 'about' },
      'POST',
      '/public-api/v1/site/pages',
      { title: 'About', slug: 'about' }
    ],
    [
      'insert_site_blocks',
      {
        pageId: PAGE_ID,
        blocks: [{ type: 'heading', props: { title: 'Hi' } }],
        position: { kind: 'section', index: 0 }
      },
      'POST',
      `/public-api/v1/site/pages/${PAGE_ID}/blocks`,
      { blocks: [{ type: 'heading', props: { title: 'Hi' } }], position: { kind: 'section', index: 0 } }
    ],
    [
      'update_site_block',
      { pageId: PAGE_ID, blockId: 'b1', props: { title: 'New', subtitle: null } },
      'PATCH',
      `/public-api/v1/site/pages/${PAGE_ID}/blocks/b1`,
      { props: { title: 'New', subtitle: null } }
    ],
    [
      'remove_site_block',
      { pageId: PAGE_ID, blockId: 'b1' },
      'DELETE',
      `/public-api/v1/site/pages/${PAGE_ID}/blocks/b1`,
      undefined
    ],
    ['set_site_theme', { preset: 'minimal' }, 'PUT', '/public-api/v1/site/theme', { preset: 'minimal', overrides: {} }],
    [
      'update_site_page',
      { pageId: PAGE_ID, title: 'About us', showInNav: true },
      'PATCH',
      `/public-api/v1/site/pages/${PAGE_ID}`,
      { title: 'About us', showInNav: true }
    ],
    ['get_site_chrome', {}, 'GET', '/public-api/v1/site/chrome', undefined],
    [
      'set_site_chrome',
      { announcement: { enabled: true, text: 'New cohort' } },
      'PUT',
      '/public-api/v1/site/chrome',
      expect.objectContaining({
        announcement: expect.objectContaining({ enabled: true, text: 'New cohort' }),
        header: expect.objectContaining({ items: [] })
      })
    ],
    ['get_site_checks', {}, 'GET', '/public-api/v1/site/checks', undefined]
  ])('%s calls the site API', async (name, args, method, path, body) => {
    const { client, requests } = await connectRecording({ ok: true });
    const result = await callText(client, name, args);

    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0]!.text)).toEqual({ ok: true });
    expect(requests).toEqual([{ method, path, body }]);
  });

  it('defaults the insert position and keeps the page id out of the request body', async () => {
    const { client, requests } = await connectRecording();

    await callText(client, 'insert_site_blocks', { pageId: PAGE_ID, blocks: [{ type: 'eyebrow' }] });

    expect(requests[0]!.body).toEqual({
      blocks: [{ type: 'eyebrow', props: {} }],
      position: { kind: 'section' }
    });
  });

  it.each([
    ['an unknown block type', 'insert_site_blocks', { pageId: PAGE_ID, blocks: [{ type: 'script' }] }],
    ['no blocks', 'insert_site_blocks', { pageId: PAGE_ID, blocks: [] }],
    ['a non-uuid page id', 'get_site_page', { pageId: 'home' }],
    ['an empty block update', 'update_site_block', { pageId: PAGE_ID, blockId: 'b1' }],
    ['an unknown theme preset', 'set_site_theme', { preset: 'neon' }],
    ['a page update with no setting', 'update_site_page', { pageId: PAGE_ID, createRedirect: true }],
    ['a reserved-format slug', 'update_site_page', { pageId: PAGE_ID, slug: 'About Us' }],
    ['a header that is not an object', 'set_site_chrome', { header: 'Acme' }]
  ])('rejects %s before calling the API', async (_label, name, args) => {
    const { client, requests } = await connectRecording();
    const outcome = await callText(client, name, args).catch((error: unknown) => ({ isError: true, error }));

    expect(outcome.isError).toBe(true);
    expect(requests).toEqual([]);
  });

  it('returns a plan error from the API as a tool error with its code and status', async () => {
    const client = await connect(
      { includeLocalFileTools: false },
      async () =>
        new Response(
          JSON.stringify({ success: false, error: 'Custom pages require a paid plan', code: 'UPGRADE_REQUIRED' }),
          {
            status: 403
          }
        )
    );
    const result = await callText(client, 'create_site_page', { title: 'About', slug: 'about' });

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0]!.text)).toMatchObject({ code: 'UPGRADE_REQUIRED', status: 403 });
  });
});
