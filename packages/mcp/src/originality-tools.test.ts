import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';

import { ClassroomIoApiClient } from './api-client';
import { createMcpServer } from './server';

type Recorded = { url: string; method?: string; body: unknown };

const BASE = 'https://api.example.com/public-api/v1';
const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const SUBMISSION_ID = '22222222-2222-4222-8222-222222222222';
const EXERCISE_ID = '33333333-3333-4333-8333-333333333333';
const MATCH_ID = '44444444-4444-4444-8444-444444444444';

async function connect() {
  const requests: Recorded[] = [];
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined
    });

    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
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

const course = { courseId: COURSE_ID };
const submission = { courseId: COURSE_ID, submissionId: SUBMISSION_ID };
const exercise = { courseId: COURSE_ID, exerciseId: EXERCISE_ID };
const submissionPath = `/courses/${COURSE_ID}/submissions/${SUBMISSION_ID}/originality`;
const exercisePath = `/courses/${COURSE_ID}/exercises/${EXERCISE_ID}`;

describe('Originality MCP tools', () => {
  it('marks reads read-only and writes as non-destructive', async () => {
    const { tools } = await (await connect()).client.listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));

    for (const name of [
      'get_originality_settings',
      'get_exercise_originality_settings',
      'get_submission_originality',
      'get_submission_originality_source',
      'get_exercise_originality_overview',
      'get_exercise_originality_clusters'
    ]) {
      expect(byName.get(name)?.annotations, name).toMatchObject({ readOnlyHint: true });
    }
    for (const name of [
      'update_originality_settings',
      'update_exercise_originality_settings',
      'recheck_submission_originality',
      'review_submission_originality',
      'recheck_exercise_originality'
    ]) {
      expect(byName.get(name)?.annotations, name).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    }
  });

  it.each([
    ['get_originality_settings', {}, 'GET', '/organization/originality-settings', undefined],
    [
      'update_originality_settings',
      { enabled: true, minMatchWords: 12 },
      'PATCH',
      '/organization/originality-settings',
      { enabled: true, minMatchWords: 12 }
    ],
    ['get_exercise_originality_settings', exercise, 'GET', `${exercisePath}/originality-settings`, undefined],
    [
      'update_exercise_originality_settings',
      { ...exercise, enabled: null, referenceText: 'Template' },
      'PATCH',
      `${exercisePath}/originality-settings`,
      { enabled: null, referenceText: 'Template' }
    ],
    ['get_submission_originality', submission, 'GET', submissionPath, undefined],
    [
      'get_submission_originality_source',
      { ...submission, matchId: MATCH_ID },
      'GET',
      `${submissionPath}/sources/${MATCH_ID}`,
      undefined
    ],
    ['recheck_submission_originality', submission, 'POST', `${submissionPath}/checks`, undefined],
    [
      'review_submission_originality',
      { ...submission, reviewStatus: 'needs_follow_up', reviewNote: 'Talk to the student' },
      'PATCH',
      submissionPath,
      { reviewStatus: 'needs_follow_up', reviewNote: 'Talk to the student' }
    ],
    ['get_exercise_originality_overview', exercise, 'GET', `${exercisePath}/originality`, undefined],
    ['get_exercise_originality_clusters', exercise, 'GET', `${exercisePath}/originality/clusters`, undefined],
    [
      'update_originality_settings',
      { paraphraseEnabled: false, webSourcesEnabled: true, processEvidenceEnabled: true },
      'PATCH',
      '/organization/originality-settings',
      { paraphraseEnabled: false, webSourcesEnabled: true, processEvidenceEnabled: true }
    ],
    [
      'update_exercise_originality_settings',
      { ...exercise, webSourcesEnabled: false, processEvidenceEnabled: true },
      'PATCH',
      `${exercisePath}/originality-settings`,
      { webSourcesEnabled: false, processEvidenceEnabled: true }
    ],
    ['recheck_exercise_originality', exercise, 'POST', `${exercisePath}/originality/checks`, undefined]
  ])('%s sends the matching public API request', async (name, args, method, route, body) => {
    const { client, requests } = await connect();

    const result = await client.callTool({ name, arguments: args });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([{ url: `${BASE}${route}`, method, body }]);
  });

  it('tells agents what web sources cost and that exercises opt in to writing traces', async () => {
    const { tools } = await (await connect()).client.listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    const orgFields = byName.get('update_originality_settings')?.inputSchema.properties as Record<
      string,
      { description?: string }
    >;
    const exerciseFields = byName.get('update_exercise_originality_settings')?.inputSchema.properties as Record<
      string,
      { description?: string }
    >;

    expect(orgFields.webSourcesEnabled.description).toContain('3,000 AI credits');
    expect(orgFields.processEvidenceEnabled.description).toContain('update_exercise_originality_settings');
    expect(exerciseFields.webSourcesEnabled.description).toContain('only turn web sources off');
    expect(exerciseFields.courseId).toBeDefined();
  });

  it.each([
    ['update_originality_settings', {}],
    ['update_originality_settings', { retentionMonths: 0 }],
    ['update_exercise_originality_settings', exercise],
    ['update_exercise_originality_settings', { ...exercise, processEvidenceEnabled: null }],
    ['update_originality_settings', { webSourcesEnabled: null }],
    ['get_exercise_originality_clusters', { ...course, exerciseId: 'not-a-uuid' }],
    ['review_submission_originality', { ...submission, reviewStatus: 'plagiarised' }],
    ['get_submission_originality', { ...course, submissionId: 'not-a-uuid' }]
  ])('%s rejects %j before calling the API', async (name, args) => {
    const { client, requests } = await connect();

    const result = await client.callTool({ name, arguments: args });

    expect(result.isError).toBe(true);
    expect(requests).toEqual([]);
  });
});
