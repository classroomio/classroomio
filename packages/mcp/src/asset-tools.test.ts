import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';

import { ClassroomIoApiClient } from './api-client';
import { createMcpServer } from './server';

type Recorded = { url: string; method?: string; body: unknown };

const BASE = 'https://api.example.com/public-api/v1';
const ASSET_ID = '3f0d8a3e-6f43-4f5b-9a2a-0d7a0c3b1e11';
const ASSET = {
  id: ASSET_ID,
  kind: 'image',
  status: 'active',
  title: 'Launch image',
  metadata: { alt: 'Students around a laptop' }
};
const PAGINATION = { page: 2, limit: 50, total: 1, totalPages: 1 };

async function connect(responder?: (request: Recorded) => unknown) {
  const requests: Recorded[] = [];
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = {
      url: String(input),
      method: init?.method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined
    };
    requests.push(request);
    const data = responder?.(request) ?? ASSET;

    return new Response(JSON.stringify({ success: true, data, pagination: PAGINATION }), { status: 200 });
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

function resultData(result: Awaited<ReturnType<Client['callTool']>>) {
  return JSON.parse((result.content as { text: string }[])[0]!.text);
}

describe('asset MCP tools', () => {
  it('registers all four tools remotely with the expected annotations', async () => {
    const { tools } = await (await connect()).client.listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));

    expect([...byName.keys()]).toEqual(
      expect.arrayContaining(['list_assets', 'get_asset', 'update_asset', 'delete_asset'])
    );
    expect(byName.get('list_assets')?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(byName.get('get_asset')?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(byName.get('update_asset')?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true
    });
    expect(byName.get('delete_asset')?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });

  it('lists assets with every generic filter and returns their pagination', async () => {
    const { client, requests } = await connect(() => [ASSET]);

    const result = await client.callTool({
      name: 'list_assets',
      arguments: {
        kind: 'image',
        status: 'active',
        search: 'launch',
        includeExternal: false,
        page: 2,
        limit: 50
      }
    });

    expect(result.isError).toBeFalsy();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ method: 'GET', body: undefined });
    const requestUrl = new URL(requests[0]!.url);
    expect(requestUrl.pathname).toBe('/public-api/v1/assets');
    expect(Object.fromEntries(requestUrl.searchParams)).toEqual({
      page: '2',
      limit: '50',
      kind: 'image',
      status: 'active',
      search: 'launch',
      includeExternal: 'false'
    });
    expect(resultData(result)).toEqual({ data: [ASSET], pagination: PAGINATION });
  });

  it('rejects an overlong search before calling the public API', async () => {
    const { client, requests } = await connect();

    const result = await client.callTool({ name: 'list_assets', arguments: { search: 'a'.repeat(201) } });

    expect(result.isError).toBe(true);
    expect(requests).toHaveLength(0);
  });

  it('gets one asset through the public API and returns it', async () => {
    const { client, requests } = await connect();

    const result = await client.callTool({ name: 'get_asset', arguments: { assetId: ASSET_ID } });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([{ url: `${BASE}/assets/${ASSET_ID}`, method: 'GET', body: undefined }]);
    expect(resultData(result)).toEqual(ASSET);
  });

  it('sends every supplied update field without the asset id and returns the updated asset', async () => {
    const { client, requests } = await connect();
    const payload = {
      title: 'Renamed image',
      description: 'Course launch artwork',
      thumbnailUrl: 'https://media.example.com/launch-thumb.png',
      durationSeconds: 0,
      aspectRatio: '16:9',
      status: 'archived',
      metadata: { alt: 'New alt text', focalPoint: 'center' }
    };

    const result = await client.callTool({ name: 'update_asset', arguments: { assetId: ASSET_ID, ...payload } });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([{ url: `${BASE}/assets/${ASSET_ID}`, method: 'PATCH', body: payload }]);
    expect(resultData(result)).toEqual(ASSET);
  });

  it('deletes one asset through the public API and returns the result', async () => {
    const { client, requests } = await connect();

    const result = await client.callTool({ name: 'delete_asset', arguments: { assetId: ASSET_ID } });

    expect(result.isError).toBeFalsy();
    expect(requests).toEqual([{ url: `${BASE}/assets/${ASSET_ID}`, method: 'DELETE', body: undefined }]);
    expect(resultData(result)).toEqual(ASSET);
  });
});
