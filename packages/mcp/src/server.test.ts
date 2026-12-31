import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { ORG_ANALYTICS_TOOLS } from '@cio/utils/constants/analytics-pages';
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
  it('registers migration tools and exposes the local file tool only locally', async () => {
    const remote = await connect({ includeLocalFileTools: false });
    const remoteNames = (await remote.listTools()).tools.map((tool) => tool.name);
    expect(remoteNames).toContain('start_course_migration');
    expect(remoteNames).toContain('get_course_migration');
    expect(remoteNames).toContain('start_analyzed_migration');
    expect(remoteNames).toContain('launch_course_migration');
    expect(remoteNames).not.toContain('upload_migration_file');

    const local = await connect({ includeLocalFileTools: true });
    const localNames = (await local.listTools()).tools.map((tool) => tool.name);
    expect(localNames).toContain('upload_migration_file');
  });

  it('starts, reads and launches migrations through the public API', async () => {
    const requests: { url: string; method?: string; body: unknown }[] = [];
    const respond = async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input),
        method: init?.method,
        body: init?.body ? JSON.parse(String(init.body)) : null
      });
      const migrationId = '4ec982c4-4ef4-4cf7-9f3f-5ae6b6f2b51e';
      if (String(input).endsWith('/launch') || String(input).endsWith('/start')) {
        return new Response(JSON.stringify({ success: true, data: { migrationId, status: 'QUEUED' } }), {
          status: 202
        });
      }
      if (String(input).includes('/mappings')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }
          }),
          { status: 200 }
        );
      }
      if (String(input).endsWith(`/migrations/${migrationId}`)) {
        return new Response(JSON.stringify({ success: true, data: { id: migrationId, status: 'SUCCEEDED' } }), {
          status: 200
        });
      }
      return new Response(JSON.stringify({ success: true, data: { migrationId, status: 'QUEUED' } }), { status: 202 });
    };
    const client = await connect({ includeLocalFileTools: false }, respond as typeof fetch);

    await client.callTool({
      name: 'start_course_migration',
      arguments: {
        package: {
          formatVersion: 1,
          source: { system: 'test' },
          courses: [
            {
              sourceId: 'course-1',
              title: 'Imported course',
              description: '',
              sections: [],
              lessons: [],
              exercises: []
            }
          ],
          students: [],
          skipped: []
        },
        dryRun: false
      }
    });
    await client.callTool({
      name: 'get_course_migration',
      arguments: { migrationId: '4ec982c4-4ef4-4cf7-9f3f-5ae6b6f2b51e', page: 1, limit: 20 }
    });
    await client.callTool({
      name: 'start_analyzed_migration',
      arguments: { migrationId: '4ec982c4-4ef4-4cf7-9f3f-5ae6b6f2b51e' }
    });
    await client.callTool({
      name: 'launch_course_migration',
      arguments: {
        migrationId: '4ec982c4-4ef4-4cf7-9f3f-5ae6b6f2b51e',
        publish: true,
        sendEmail: false,
        sendWebhooks: true
      }
    });

    expect(requests).toEqual([
      {
        url: 'https://api.example.com/public-api/v1/migrations',
        method: 'POST',
        body: {
          package: {
            formatVersion: 1,
            source: { system: 'test' },
            courses: [
              {
                sourceId: 'course-1',
                title: 'Imported course',
                description: '',
                sections: [],
                lessons: [],
                exercises: []
              }
            ],
            students: [],
            skipped: []
          },
          dryRun: false
        }
      },
      {
        url: 'https://api.example.com/public-api/v1/migrations/4ec982c4-4ef4-4cf7-9f3f-5ae6b6f2b51e',
        method: 'GET',
        body: null
      },
      {
        url: 'https://api.example.com/public-api/v1/migrations/4ec982c4-4ef4-4cf7-9f3f-5ae6b6f2b51e/mappings?page=1&limit=20',
        method: 'GET',
        body: null
      },
      {
        url: 'https://api.example.com/public-api/v1/migrations/4ec982c4-4ef4-4cf7-9f3f-5ae6b6f2b51e/start',
        method: 'POST',
        body: null
      },
      {
        url: 'https://api.example.com/public-api/v1/migrations/4ec982c4-4ef4-4cf7-9f3f-5ae6b6f2b51e/launch',
        method: 'POST',
        body: { publish: true, sendEmail: false, sendWebhooks: true }
      }
    ]);
  });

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

  it.each([
    ['invite_team_members', { emails: ['new@example.com'], roleId: 2 }],
    ['update_team_member', { memberId: 7, roleId: 1 }]
  ])('returns the team-member limit from %s as an upgrade error', async (name, args) => {
    const refuse = async () =>
      new Response(
        JSON.stringify({
          success: false,
          error: 'This organization has reached its 2-member team limit',
          code: 'UPGRADE_REQUIRED'
        }),
        { status: 403 }
      );
    const client = await connect({ includeLocalFileTools: false }, refuse);

    const result = await client.callTool({ name, arguments: args });

    expect(result.isError).toBe(true);
    expect(JSON.parse((result.content as { text: string }[])[0]!.text)).toEqual({
      error: 'This organization has reached its 2-member team limit',
      code: 'UPGRADE_REQUIRED',
      status: 403
    });
  });

  it("lists the key creator's own enrollments with the feed's filters, sort and counts", async () => {
    const requests: string[] = [];
    const feed = async (input: string | URL | Request) => {
      requests.push(String(input));

      return new Response(
        JSON.stringify({
          success: true,
          data: [{ kind: 'learning_path', data: { id: 'path-1' } }],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          counts: { byStatus: { notStarted: 0, inProgress: 1 }, byKind: { course: 0, learningPath: 1 } }
        }),
        { status: 200 }
      );
    };
    const client = await connect({ includeLocalFileTools: false }, feed as typeof fetch);

    const { tools } = await client.listTools();
    const tool = tools.find((candidate) => candidate.name === 'list_my_enrollments');
    expect(tool?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });

    const result = await client.callTool({
      name: 'list_my_enrollments',
      arguments: { status: 'in_progress', sort: 'name', order: 'desc' }
    });

    const requestUrl = new URL(requests[0]!);
    expect(requestUrl.pathname).toBe('/public-api/v1/enrolled');
    expect(Object.fromEntries(requestUrl.searchParams)).toEqual({
      page: '1',
      limit: '20',
      status: 'in_progress',
      kind: 'all',
      sort: 'name',
      order: 'desc'
    });
    expect(JSON.parse((result.content as { text: string }[])[0]!.text)).toEqual({
      data: [{ kind: 'learning_path', data: { id: 'path-1' } }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      counts: { byStatus: { notStarted: 0, inProgress: 1 }, byKind: { course: 0, learningPath: 1 } }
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

  it('serves complete_video_upload remotely and posts to the asset completion endpoint', async () => {
    const assetId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
    const requests: { url: string; method?: string }[] = [];
    const respond = async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), method: init?.method });
      const data = { assetId, status: 'processing', hlsStatus: 'pending' };

      return new Response(JSON.stringify({ success: true, data }), { status: 200 });
    };
    const client = await connect({ includeLocalFileTools: false }, respond as typeof fetch);

    const result = await client.callTool({ name: 'complete_video_upload', arguments: { assetId } });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([
      { url: `https://api.example.com/public-api/v1/assets/${assetId}/complete`, method: 'POST' }
    ]);
  });

  it('uploads a local video and completes it so it is processed without a lesson', async () => {
    const assetId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
    const directory = await mkdtemp(join(tmpdir(), 'cio-mcp-video-'));
    const filePath = join(directory, 'welcome.mp4');
    await writeFile(filePath, Buffer.from('fake-video-bytes'));
    const calls: string[] = [];
    const api = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method} ${url}`);
      const data = url.endsWith('/complete')
        ? { assetId, status: 'processing', hlsStatus: 'pending' }
        : { assetId, uploadUrl: 'https://storage.example.com/upload', expiresAt: '2026-11-26T00:00:00Z' };

      return new Response(JSON.stringify({ success: true, data }), { status: url.endsWith('/complete') ? 200 : 201 });
    };
    const storage = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method} ${String(input)}`);

      return new Response(null, { status: 200 });
    });
    vi.stubGlobal('fetch', storage);

    try {
      const client = await connect({ includeLocalFileTools: true }, api as typeof fetch);
      const result = await client.callTool({ name: 'upload_video', arguments: { filePath } });

      expect(result.isError).toBeFalsy();
      expect(calls).toEqual([
        'POST https://api.example.com/public-api/v1/assets',
        'PUT https://storage.example.com/upload',
        `POST https://api.example.com/public-api/v1/assets/${assetId}/complete`
      ]);
      expect(JSON.parse((result.content as { text: string }[])[0]!.text)).toMatchObject({
        assetId,
        status: 'processing',
        hlsStatus: 'pending'
      });
    } finally {
      vi.unstubAllGlobals();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('returns the assetId when an uploaded video cannot be completed, so it is not uploaded twice', async () => {
    const assetId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
    const directory = await mkdtemp(join(tmpdir(), 'cio-mcp-video-'));
    const filePath = join(directory, 'welcome.mp4');
    await writeFile(filePath, Buffer.from('fake-video-bytes'));
    const api = async (input: RequestInfo | URL) =>
      String(input).endsWith('/complete')
        ? new Response(JSON.stringify({ success: false, error: 'Unavailable' }), { status: 503 })
        : new Response(
            JSON.stringify({ success: true, data: { assetId, uploadUrl: 'https://storage.example.com/upload' } }),
            { status: 201 }
          );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 200 }))
    );

    try {
      const client = await connect({ includeLocalFileTools: true }, api as typeof fetch);
      const result = await client.callTool({ name: 'upload_video', arguments: { filePath } });
      const [content] = result.content as { text: string }[];

      expect(result.isError).toBe(true);
      expect(content!.text).toContain(assetId);
      expect(content!.text).toContain('complete_video_upload');
    } finally {
      vi.unstubAllGlobals();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('still returns the uploaded asset when processing could not be queued yet', async () => {
    const assetId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
    const directory = await mkdtemp(join(tmpdir(), 'cio-mcp-video-'));
    const filePath = join(directory, 'welcome.mp4');
    await writeFile(filePath, Buffer.from('fake-video-bytes'));
    const api = async (input: RequestInfo | URL) =>
      String(input).endsWith('/complete')
        ? new Response(
            JSON.stringify({
              success: false,
              error: 'The video was uploaded, but its media processing could not be queued.',
              code: 'MEDIA_PROCESSING_NOT_QUEUED'
            }),
            { status: 503 }
          )
        : new Response(
            JSON.stringify({ success: true, data: { assetId, uploadUrl: 'https://storage.example.com/upload' } }),
            { status: 201 }
          );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 200 }))
    );

    try {
      const client = await connect({ includeLocalFileTools: true }, api as typeof fetch);
      const result = await client.callTool({ name: 'upload_video', arguments: { filePath } });
      const [content] = result.content as { text: string }[];

      expect(result.isError).toBeFalsy();
      expect(JSON.parse(content!.text)).toMatchObject({ assetId, processingQueued: false });
      expect(content!.text).toContain('complete_video_upload');
    } finally {
      vi.unstubAllGlobals();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('reads, regenerates and sets video thumbnails through the asset thumbnail endpoints', async () => {
    const assetId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
    const requests: { url: string; method?: string; body: unknown }[] = [];
    const respond = async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input),
        method: init?.method,
        body: init?.body ? JSON.parse(String(init.body)) : null
      });

      return new Response(JSON.stringify({ success: true, data: { assetId } }), { status: 200 });
    };
    const client = await connect({ includeLocalFileTools: false }, respond as typeof fetch);

    await client.callTool({ name: 'get_asset_thumbnails', arguments: { assetId } });
    await client.callTool({ name: 'regenerate_asset_thumbnails', arguments: { assetId } });
    await client.callTool({
      name: 'set_asset_thumbnail',
      arguments: { assetId, url: 'https://media.example.com/t.jpg' }
    });

    const base = `https://api.example.com/public-api/v1/assets/${assetId}`;
    expect(requests).toEqual([
      { url: `${base}/thumbnails`, method: 'GET', body: null },
      { url: `${base}/thumbnails/regenerate`, method: 'POST', body: null },
      { url: `${base}/thumbnail`, method: 'PUT', body: { url: 'https://media.example.com/t.jpg' } }
    ]);
  });

  it('exposes the same tools apart from the local file tools', async () => {
    const local = (await (await connect({ includeLocalFileTools: true })).listTools()).tools.map((tool) => tool.name);
    const remote = (await (await connect({ includeLocalFileTools: false })).listTools()).tools.map((tool) => tool.name);

    expect(local.filter((name) => !remote.includes(name))).toEqual([
      'upload_video',
      'upload_scorm_package',
      'upload_document',
      'upload_migration_file'
    ]);
  });

  it('sends the course access instructions when a client connects', async () => {
    const client = await connect({ includeLocalFileTools: false });
    const instructions = client.getInstructions() ?? '';

    expect(instructions).toContain('update_course_settings');
    expect(instructions).toContain('set_course_content_released');
    expect(instructions).toContain('sequential');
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

describe('academy tools', () => {
  it('registers list, create and delete, and marks delete as destructive', async () => {
    const { tools } = await (await connect({ includeLocalFileTools: false })).listTools();
    const byName = (name: string) => tools.find((candidate) => candidate.name === name);

    expect(byName('list_academies')?.annotations).toMatchObject({ readOnlyHint: true });
    expect(byName('create_academy')?.inputSchema.required).toEqual(expect.arrayContaining(['name', 'siteName']));
    expect(byName('delete_academy')?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });

  it('calls the academies endpoints and returns a limit error with its code', async () => {
    const calls: { method?: string; url: string; body?: string }[] = [];
    const respond = async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ method: init?.method, url: String(url), body: init?.body as string | undefined });
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ success: false, error: 'Limit', code: 'ORGANIZATION_LIMIT_REACHED' }), {
          status: 409
        });
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    };
    const client = await connect({ includeLocalFileTools: false }, respond as typeof fetch);
    const academyId = '2f1d0b8e-1c1c-4b6e-9a0a-5d0f6f0f6f0f';

    await client.callTool({ name: 'list_academies', arguments: {} });
    await client.callTool({ name: 'delete_academy', arguments: { academyId } });
    const created = await client.callTool({
      name: 'create_academy',
      arguments: { name: 'Second Academy', siteName: 'second' }
    });

    expect(calls.map((call) => `${call.method} ${new URL(call.url).pathname}`)).toEqual([
      'GET /public-api/v1/organization/academies',
      `DELETE /public-api/v1/organization/academies/${academyId}`,
      'POST /public-api/v1/organization/academies'
    ]);
    expect(JSON.parse(calls[2]!.body!)).toEqual({ name: 'Second Academy', siteName: 'second' });
    expect(created.isError).toBe(true);
    expect(JSON.parse((created.content as { text: string }[])[0]!.text)).toMatchObject({
      code: 'ORGANIZATION_LIMIT_REACHED',
      status: 409
    });
  });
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
