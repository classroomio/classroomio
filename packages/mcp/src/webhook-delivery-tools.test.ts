import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';

import { ClassroomIoApiClient } from './api-client';
import { createMcpServer } from './server';

type Recorded = { url: string; method?: string; body: unknown };

const BASE = 'https://api.example.com/public-api/v1';
const WEBHOOK_ID = '3f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e11';

async function connect() {
  const requests: Recorded[] = [];
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined
    });

    return new Response(JSON.stringify({ success: true, data: { items: [], nextCursor: null } }), { status: 200 });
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

describe('webhook delivery MCP tools', () => {
  it('lists the three tools with the right annotations', async () => {
    const { tools } = await (await connect()).client.listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));

    expect(byName.get('list_webhook_deliveries')?.annotations).toMatchObject({ readOnlyHint: true });
    expect(byName.get('get_webhook_delivery')?.annotations).toMatchObject({ readOnlyHint: true });
    expect(byName.get('redeliver_webhook_delivery')?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false
    });
  });

  it.each([
    [
      'list_webhook_deliveries',
      {
        webhookId: WEBHOOK_ID,
        status: 'GAVE_UP',
        eventType: 'course.completed',
        from: '2026-12-01T00:00:00Z',
        limit: 5
      },
      'GET',
      `/webhooks/deliveries?webhookId=${WEBHOOK_ID}&status=GAVE_UP&eventType=course.completed&from=2026-12-01T00%3A00%3A00Z&limit=5`
    ],
    ['get_webhook_delivery', { deliveryId: 'whd_1' }, 'GET', '/webhooks/deliveries/whd_1'],
    ['redeliver_webhook_delivery', { deliveryId: 'whd_1' }, 'POST', '/webhooks/deliveries/whd_1/redeliver']
  ])('%s sends the matching public API request', async (name, args, method, route) => {
    const { client, requests } = await connect();

    const result = await client.callTool({ name, arguments: args });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([{ url: `${BASE}${route}`, method, body: undefined }]);
  });

  it('rejects an unknown status before calling the API', async () => {
    const { client, requests } = await connect();

    const result = await client.callTool({ name: 'list_webhook_deliveries', arguments: { status: 'BOGUS' } });

    expect(result.isError).toBe(true);
    expect(requests).toHaveLength(0);
  });
});
