import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ClassroomIoApiClient } from './api-client';
import { createMcpServer } from './server';

type Recorded = { url: string; method?: string; body: unknown };

const BASE = 'https://api.example.com/public-api/v1';
const COURSE_ID = '3f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e11';
const ACTIVITY_ID = '4f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e12';
const PROFILE_ID = '5f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e13';
const ASSET_ID = '6f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e14';
const VERSION_ID = '7f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e15';

const SCORM_TOOLS = [
  'create_course_activity',
  'get_course_activity',
  'update_course_activity',
  'update_course_activity_settings',
  'attach_course_activity_package',
  'detach_course_activity_package',
  'delete_course_activity',
  'list_course_activity_results',
  'export_course_activity_results',
  'get_course_activity_student_results',
  'reset_course_activity_student',
  'convert_course_to_standard',
  'list_scorm_packages',
  'get_scorm_package',
  'get_scorm_package_download_url',
  'create_scorm_package_upload',
  'create_scorm_package_version',
  'process_scorm_package_version',
  'set_scorm_package_current_version',
  'create_courses_from_scorm_packages'
];

async function connect(includeLocalFileTools: boolean, responder?: (request: Recorded) => unknown) {
  const requests: Recorded[] = [];
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = {
      url: String(input),
      method: init?.method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined
    };
    requests.push(request);
    const data = responder?.(request) ?? {};

    return new Response(
      JSON.stringify({ success: true, data, pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
      {
        status: 200
      }
    );
  };
  const apiClient = new ClassroomIoApiClient(
    {
      CLASSROOMIO_API_URL: 'https://api.example.com',
      CLASSROOMIO_API_KEY: 'cio_mcp_test',
      CLASSROOMIO_USER_AGENT: 'test'
    },
    { fetch: fetchImpl as typeof fetch }
  );
  const server = createMcpServer(apiClient, { includeLocalFileTools });
  const client = new Client({ name: 'test', version: '1' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  return { client, requests };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SCORM MCP tools', () => {
  it('serves every SCORM tool remotely and adds upload_scorm_package only locally', async () => {
    const remote = (await (await connect(false)).client.listTools()).tools.map((tool) => tool.name);
    const local = (await (await connect(true)).client.listTools()).tools.map((tool) => tool.name);

    expect(remote).toEqual(expect.arrayContaining(SCORM_TOOLS));
    expect(remote).not.toContain('upload_scorm_package');
    expect(local).toContain('upload_scorm_package');
  });

  it.each([
    ['get_course_activity', true, false],
    ['list_course_activity_results', true, false],
    ['export_course_activity_results', true, false],
    ['list_scorm_packages', true, false],
    ['create_course_activity', false, false],
    ['update_course_activity_settings', false, false],
    ['delete_course_activity', false, true],
    ['detach_course_activity_package', false, true],
    ['reset_course_activity_student', false, true]
  ])('annotates %s as readOnly=%s, destructive=%s', async (name, readOnlyHint, destructiveHint) => {
    const { tools } = await (await connect(false)).client.listTools();

    expect(tools.find((tool) => tool.name === name)?.annotations).toMatchObject({ readOnlyHint, destructiveHint });
  });

  it.each([
    [
      'create_course_activity',
      { courseId: COURSE_ID, kind: 'scorm', title: 'Safety' },
      'POST',
      `/courses/${COURSE_ID}/activities`,
      { kind: 'scorm', title: 'Safety' }
    ],
    [
      'get_course_activity',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID },
      'GET',
      `/courses/${COURSE_ID}/activities/${ACTIVITY_ID}`,
      undefined
    ],
    [
      'update_course_activity',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID, title: 'New' },
      'PUT',
      `/courses/${COURSE_ID}/activities/${ACTIVITY_ID}`,
      { title: 'New' }
    ],
    [
      'update_course_activity_settings',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID, completionRule: 'score', minScorePercent: 80 },
      'PUT',
      `/courses/${COURSE_ID}/activities/${ACTIVITY_ID}/settings`,
      {
        completionRule: 'score',
        minScorePercent: 80,
        allowRetakes: false,
        moduleOrder: 'free',
        completionModules: 'all'
      }
    ],
    [
      'attach_course_activity_package',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID, assetId: ASSET_ID },
      'PUT',
      `/courses/${COURSE_ID}/activities/${ACTIVITY_ID}/package`,
      { assetId: ASSET_ID }
    ],
    [
      'detach_course_activity_package',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID },
      'DELETE',
      `/courses/${COURSE_ID}/activities/${ACTIVITY_ID}/package`,
      undefined
    ],
    [
      'delete_course_activity',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID },
      'DELETE',
      `/courses/${COURSE_ID}/activities/${ACTIVITY_ID}`,
      undefined
    ],
    [
      'list_course_activity_results',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID, page: 2, sort: 'score' },
      'GET',
      `/courses/${COURSE_ID}/activities/${ACTIVITY_ID}/results?page=2&limit=20&sort=score&direction=desc`,
      undefined
    ],
    [
      'export_course_activity_results',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID },
      'GET',
      `/courses/${COURSE_ID}/activities/${ACTIVITY_ID}/results/export?sort=last_launched&direction=desc`,
      undefined
    ],
    [
      'get_course_activity_student_results',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID, profileId: PROFILE_ID },
      'GET',
      `/courses/${COURSE_ID}/activities/${ACTIVITY_ID}/results/${PROFILE_ID}`,
      undefined
    ],
    [
      'reset_course_activity_student',
      { courseId: COURSE_ID, activityId: ACTIVITY_ID, profileId: PROFILE_ID },
      'POST',
      `/courses/${COURSE_ID}/activities/${ACTIVITY_ID}/results/${PROFILE_ID}/reset`,
      undefined
    ],
    [
      'convert_course_to_standard',
      { courseId: COURSE_ID },
      'POST',
      `/courses/${COURSE_ID}/convert-to-standard`,
      undefined
    ],
    ['list_scorm_packages', { search: 'saf' }, 'GET', '/scorm-packages?page=1&limit=20&search=saf', undefined],
    ['get_scorm_package', { assetId: ASSET_ID }, 'GET', `/scorm-packages/${ASSET_ID}`, undefined],
    ['get_scorm_package_download_url', { assetId: ASSET_ID }, 'GET', `/scorm-packages/${ASSET_ID}/download`, undefined],
    [
      'create_scorm_package_upload',
      { fileName: 'safety.zip', fileSize: 1024 },
      'POST',
      '/scorm-packages',
      { fileName: 'safety.zip', fileSize: 1024 }
    ],
    [
      'create_scorm_package_version',
      { assetId: ASSET_ID, fileSize: 2048 },
      'POST',
      `/scorm-packages/${ASSET_ID}/versions`,
      { fileSize: 2048 }
    ],
    [
      'process_scorm_package_version',
      { assetId: ASSET_ID, versionId: VERSION_ID },
      'POST',
      `/scorm-packages/${ASSET_ID}/versions/${VERSION_ID}/process`,
      undefined
    ],
    [
      'set_scorm_package_current_version',
      { assetId: ASSET_ID, versionId: VERSION_ID, closeOpenAttempts: true },
      'POST',
      `/scorm-packages/${ASSET_ID}/versions/${VERSION_ID}/current`,
      { closeOpenAttempts: true }
    ],
    [
      'create_courses_from_scorm_packages',
      { assetIds: [ASSET_ID] },
      'POST',
      '/scorm-packages/courses',
      { assetIds: [ASSET_ID], courseType: 'SELF_PACED' }
    ]
  ])('%s sends the matching public API request', async (name, args, method, route, body) => {
    const { client, requests } = await connect(false);

    const result = await client.callTool({ name, arguments: args });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([{ url: `${BASE}${route}`, method, body }]);
  });

  it('returns the results summary with the paged rows', async () => {
    const { client } = await connect(false);
    const result = await client.callTool({
      name: 'list_course_activity_results',
      arguments: { courseId: COURSE_ID, activityId: ACTIVITY_ID }
    });
    const text = (result.content as { text: string }[])[0]!.text;

    expect(JSON.parse(text)).toHaveProperty('pagination');
    expect(JSON.parse(text)).toHaveProperty('data');
  });

  it('rejects settings that need a minimum score but send none', async () => {
    const { client, requests } = await connect(false);

    const result = await client.callTool({
      name: 'update_course_activity_settings',
      arguments: { courseId: COURSE_ID, activityId: ACTIVITY_ID, completionRule: 'score' }
    });

    expect(result.isError).toBe(true);
    expect(requests).toEqual([]);
  });

  it('returns a plan refusal as a tool error with its code', async () => {
    const apiClient = new ClassroomIoApiClient(
      {
        CLASSROOMIO_API_URL: 'https://api.example.com',
        CLASSROOMIO_API_KEY: 'cio_mcp_test',
        CLASSROOMIO_USER_AGENT: 'test'
      },
      {
        fetch: (async () =>
          new Response(
            JSON.stringify({ success: false, error: 'SCORM packages require a paid plan', code: 'UPGRADE_REQUIRED' }),
            {
              status: 403
            }
          )) as typeof fetch
      }
    );
    const server = createMcpServer(apiClient, { includeLocalFileTools: false });
    const client = new Client({ name: 'test', version: '1' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const result = await client.callTool({
      name: 'create_course_activity',
      arguments: { courseId: COURSE_ID, kind: 'scorm' }
    });

    expect(result.isError).toBe(true);
    expect(JSON.parse((result.content as { text: string }[])[0]!.text)).toMatchObject({
      code: 'UPGRADE_REQUIRED',
      status: 403
    });
  });
});

describe('upload_scorm_package', () => {
  it('reserves the package, PUTs the ZIP to the upload URL and starts processing', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'scorm-'));
    const filePath = path.join(directory, 'safety.zip');
    await writeFile(filePath, Buffer.from('zip-bytes'));
    const putCalls: { url: string; contentType: string | null }[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      putCalls.push({ url: String(input), contentType: new Headers(init?.headers).get('content-type') });

      return new Response(null, { status: 200 });
    });
    const { client, requests } = await connect(true, (request) => {
      if (request.url.endsWith('/scorm-packages')) {
        return { asset: { id: ASSET_ID }, version: { id: VERSION_ID }, uploadUrl: 'https://storage.example.com/up' };
      }

      return { jobId: 'job-1' };
    });

    try {
      const result = await client.callTool({
        name: 'upload_scorm_package',
        arguments: { filePath, title: 'Safety' }
      });

      expect(result.isError).toBeFalsy();
      expect(JSON.parse((result.content as { text: string }[])[0]!.text)).toEqual({
        assetId: ASSET_ID,
        versionId: VERSION_ID,
        jobId: 'job-1',
        fileSize: 9
      });
      expect(requests.map((request) => `${request.method} ${request.url.replace(BASE, '')}`)).toEqual([
        'POST /scorm-packages',
        `POST /scorm-packages/${ASSET_ID}/versions/${VERSION_ID}/process`
      ]);
      expect(requests[0]!.body).toEqual({ fileName: 'safety.zip', fileSize: 9, title: 'Safety' });
      expect(putCalls).toEqual([{ url: 'https://storage.example.com/up', contentType: 'application/zip' }]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('uploads a new version of an existing package when assetId is given', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'scorm-'));
    const filePath = path.join(directory, 'safety-v2.zip');
    await writeFile(filePath, Buffer.from('zip'));
    vi.stubGlobal('fetch', async () => new Response(null, { status: 200 }));
    const { client, requests } = await connect(true, (request) =>
      request.url.endsWith('/versions')
        ? { unchanged: false, version: { id: VERSION_ID }, uploadUrl: 'https://storage.example.com/up' }
        : { jobId: 'job-2' }
    );

    try {
      const result = await client.callTool({
        name: 'upload_scorm_package',
        arguments: { filePath, assetId: ASSET_ID }
      });

      expect(JSON.parse((result.content as { text: string }[])[0]!.text)).toMatchObject({
        assetId: ASSET_ID,
        versionId: VERSION_ID,
        jobId: 'job-2'
      });
      expect(requests[0]).toMatchObject({ url: `${BASE}/scorm-packages/${ASSET_ID}/versions`, body: { fileSize: 3 } });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
