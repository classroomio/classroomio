import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';

import { ClassroomIoApiClient } from './api-client';
import { createMcpServer } from './server';

type Recorded = { url: string; method?: string; body: unknown };

const BASE = 'https://api.example.com/public-api/v1/kb';
const PAGE_ID = '3f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e11';
const SPACE_ID = '4a1e9b4f-7054-4c6c-8b3b-1e8b1d4c2f22';
const OWNER_ID = '5b2fac50-8165-4d7d-9c4c-2f9c2e5d3a33';
const SOURCE_ID = '6c3fbd61-9276-4e8e-8d5d-3a0d3f6e4b44';
const COURSE_ID = '7d4ace72-a387-4f9f-9e6e-4b1e4a7f5c55';
const LESSON_ID = '8e5bdf83-b498-4a0a-8f7f-5c2f5b8a6d66';
const CITATION_ID = '9f6ce094-c5a9-4b1b-9a8a-6d3a6c9b7e77';

async function connect() {
  const requests: Recorded[] = [];
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined
    });

    return new Response(
      JSON.stringify({ success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
      { status: 200 }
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
  const server = createMcpServer(apiClient, { includeLocalFileTools: false });
  const client = new Client({ name: 'test', version: '1' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  return { client, requests };
}

describe('Knowledge Base MCP tools', () => {
  it('marks reads read-only and trashing a page destructive', async () => {
    const { tools } = await (await connect()).client.listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));

    for (const name of [
      'search_knowledge',
      'list_kb_spaces',
      'get_kb_space',
      'list_kb_pages',
      'get_kb_page',
      'get_kb_site_settings',
      'ask_knowledge',
      'list_kb_sources',
      'get_kb_source'
    ]) {
      expect(byName.get(name)?.annotations, name).toMatchObject({ readOnlyHint: true });
    }
    expect(byName.get('delete_kb_page')?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(byName.get('disconnect_kb_source')?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true
    });
    expect(byName.get('update_kb_page')?.annotations).toMatchObject({ readOnlyHint: false });
  });

  it.each([
    [
      'search_knowledge',
      { q: 'refund policy', spaceId: SPACE_ID },
      'GET',
      `/search?q=refund+policy&spaceId=${SPACE_ID}&limit=10`,
      undefined
    ],
    ['ask_knowledge', { question: 'How do refunds work?' }, 'POST', '/ask', { question: 'How do refunds work?' }],
    ['list_kb_spaces', {}, 'GET', '/spaces', undefined],
    ['list_kb_sources', {}, 'GET', '/sources', undefined],
    ['get_kb_source', { sourceId: SOURCE_ID }, 'GET', `/sources/${SOURCE_ID}`, undefined],
    ['sync_kb_source', { sourceId: SOURCE_ID }, 'POST', `/sources/${SOURCE_ID}/sync`, undefined],
    ['disconnect_kb_source', { sourceId: SOURCE_ID }, 'DELETE', `/sources/${SOURCE_ID}`, undefined],
    ['detach_kb_page', { pageId: PAGE_ID }, 'DELETE', `/pages/${PAGE_ID}/source`, undefined],
    ['list_kb_page_lessons', { pageId: PAGE_ID }, 'GET', `/pages/${PAGE_ID}/lessons`, undefined],
    ['confirm_kb_page_lessons', { pageId: PAGE_ID }, 'POST', `/pages/${PAGE_ID}/lessons/confirm`, undefined],
    [
      'create_lesson_from_kb_page',
      { pageId: PAGE_ID, courseId: COURSE_ID, title: 'Lockout' },
      'POST',
      `/pages/${PAGE_ID}/lessons`,
      { courseId: COURSE_ID, title: 'Lockout' }
    ],
    ['get_kb_space', { spaceId: SPACE_ID }, 'GET', `/spaces/${SPACE_ID}`, undefined],
    ['create_kb_space', { name: 'Support' }, 'POST', '/spaces', { name: 'Support', visibility: 'team' }],
    [
      'update_kb_space',
      { spaceId: SPACE_ID, visibility: 'anyone' },
      'PATCH',
      `/spaces/${SPACE_ID}`,
      { visibility: 'anyone' }
    ],
    ['reorder_kb_spaces', { spaceIds: [SPACE_ID] }, 'PUT', '/spaces/order', { spaceIds: [SPACE_ID] }],
    [
      'list_kb_pages',
      { status: 'draft', needsReview: true },
      'GET',
      '/pages?page=1&limit=20&status=draft&needsReview=true',
      undefined
    ],
    ['get_kb_page', { pageId: PAGE_ID }, 'GET', `/pages/${PAGE_ID}`, undefined],
    [
      'create_kb_page',
      { title: 'Refunds', content: '<p>Hi</p>', spaceId: SPACE_ID },
      'POST',
      '/pages',
      { title: 'Refunds', content: '<p>Hi</p>', spaceId: SPACE_ID }
    ],
    ['update_kb_page', { pageId: PAGE_ID, spaceId: null }, 'PATCH', `/pages/${PAGE_ID}`, { spaceId: null }],
    ['delete_kb_page', { pageId: PAGE_ID }, 'DELETE', `/pages/${PAGE_ID}`, undefined],
    ['restore_kb_page', { pageId: PAGE_ID }, 'POST', `/pages/${PAGE_ID}/restore`, undefined],
    ['publish_kb_page', { pageId: PAGE_ID }, 'POST', `/pages/${PAGE_ID}/publish`, undefined],
    ['unpublish_kb_page', { pageId: PAGE_ID }, 'POST', `/pages/${PAGE_ID}/unpublish`, undefined],
    [
      'verify_kb_page',
      { pageId: PAGE_ID, duration: '90d' },
      'PUT',
      `/pages/${PAGE_ID}/verification`,
      { duration: '90d' }
    ],
    ['remove_kb_page_verification', { pageId: PAGE_ID }, 'DELETE', `/pages/${PAGE_ID}/verification`, undefined],
    [
      'set_kb_page_owner',
      { pageId: PAGE_ID, ownerId: OWNER_ID },
      'PUT',
      `/pages/${PAGE_ID}/owner`,
      { ownerId: OWNER_ID }
    ],
    ['get_kb_site_settings', {}, 'GET', '/site-settings', undefined],
    [
      'update_kb_site_settings',
      { home: { greeting: false } },
      'PATCH',
      '/site-settings',
      { home: { greeting: false } }
    ],
    ['update_kb_site_settings', { home: { hero: 'dots' } }, 'PATCH', '/site-settings', { home: { hero: 'dots' } }],
    [
      'update_kb_site_settings',
      { home: { silkPreset: 'ocean' } },
      'PATCH',
      '/site-settings',
      { home: { silkPreset: 'ocean' } }
    ],
    [
      'update_kb_site_settings',
      { address: { path: 'support' }, features: { askAi: true } },
      'PATCH',
      '/site-settings',
      { address: { path: 'support' }, features: { askAi: true } }
    ]
  ])('%s calls %s %s', async (name, args, method, path, body) => {
    const { client, requests } = await connect();

    const result = await client.callTool({ name, arguments: args });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([{ url: `${BASE}${path}`, method, body }]);
  });

  it('refuses an update that sends spaceId and parentId together, before calling the API', async () => {
    const { client, requests } = await connect();

    const result = await client.callTool({
      name: 'update_kb_page',
      arguments: { pageId: PAGE_ID, spaceId: SPACE_ID, parentId: PAGE_ID }
    });

    expect(result.isError).toBe(true);
    expect(requests).toEqual([]);
  });

  it.each([
    ['list_lesson_kb_citations', {}, 'GET', '', undefined],
    ['cite_kb_page_in_lesson', { pageId: PAGE_ID }, 'POST', '', { pageId: PAGE_ID }],
    [
      'update_lesson_kb_citation',
      { citationId: CITATION_ID, isRequired: true, note: 'Read before refunds' },
      'PATCH',
      `/${CITATION_ID}`,
      { isRequired: true, note: 'Read before refunds' }
    ],
    ['uncite_kb_page_in_lesson', { citationId: CITATION_ID }, 'DELETE', `/${CITATION_ID}`, undefined],
    ['mark_lesson_kb_citation_reviewed', { citationId: CITATION_ID }, 'POST', `/${CITATION_ID}/reviewed`, undefined]
  ])('calls the lesson citation route for %s', async (name, args, method, path, body) => {
    const { client, requests } = await connect();

    const result = await client.callTool({ name, arguments: { courseId: COURSE_ID, lessonId: LESSON_ID, ...args } });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([
      {
        url: `https://api.example.com/public-api/v1/courses/${COURSE_ID}/lessons/${LESSON_ID}/kb-citations${path}`,
        method,
        body
      }
    ]);
  });
});
