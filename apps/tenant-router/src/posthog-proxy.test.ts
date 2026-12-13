import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index';

const env = {
  DASHBOARD_UPSTREAM_HOST: 'dashboard.example.com',
  API_UPSTREAM_HOST: 'api.example.com',
  APEX_REDIRECT_TARGET: 'https://www.example.com',
  EMBED_HOST: 'embed.example.com',
  ADMIN_HOST: 'app.example.com',
  MCP_HOST: 'mcp.example.com',
  API_URL: 'https://api.example.com',
  HLS_SIGNING_SECRET: 'secret',
  ACTIVITY_SIGNING_SECRET: 'secret'
} as never;

describe('posthog ingest proxy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not forward cookies or authorization and strips set-cookie from the response', async () => {
    const upstream = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response('ok', { headers: { 'set-cookie': 'ph=1', 'content-type': 'text/plain' } })
    );
    vi.stubGlobal('fetch', upstream);

    const response = await worker.fetch(
      new Request('https://acme.example.com/ingest/e/', {
        method: 'POST',
        body: '{}',
        headers: {
          host: 'acme.example.com',
          cookie: 'session=secret',
          authorization: 'Bearer secret',
          'content-type': 'application/json',
          'user-agent': 'test-agent'
        }
      }),
      env
    );

    const forwarded = new Headers(upstream.mock.calls[0][1].headers);
    expect(upstream.mock.calls[0][0]).toBe('https://eu.i.posthog.com/e/');
    expect(forwarded.get('cookie')).toBeNull();
    expect(forwarded.get('authorization')).toBeNull();
    expect(forwarded.get('content-type')).toBe('application/json');
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});
