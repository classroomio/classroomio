import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config/env', () => ({
  env: {
    FLY_API_TOKEN: 'fly-token',
    FLY_APP_NAME: 'encoder-app',
    ENCODER_CALLBACK_API_URL: 'https://api.example.com'
  }
}));
vi.mock('../utils/logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { startEncoderMachine } from './fly-machines';

const JOB_ENV = {
  CIO_ASSET_ID: 'asset-1',
  CIO_JOB_TOKEN: 'token-new',
  CIO_JOB_ATTEMPT: '2',
  CIO_SOURCE_URL: 'https://storage.example.com/source',
  CIO_API_URL: 'https://api.example.com'
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function callsTo(fetchMock: ReturnType<typeof vi.fn>, method: string): string[] {
  return fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === method).map(([url]) => String(url));
}

describe('startEncoderMachine on a 409 name collision', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reuses a running machine that was created from this same request', async () => {
    fetchMock
      .mockResolvedValueOnce(json(409, { error: 'already_exists' }))
      .mockResolvedValueOnce(
        json(200, [
          { id: 'm-same', name: 'encode-asset-1', state: 'started', config: { env: { CIO_JOB_TOKEN: 'token-new' } } }
        ])
      );

    await expect(startEncoderMachine(JOB_ENV)).resolves.toBe('m-same');
    expect(callsTo(fetchMock, 'DELETE')).toEqual([]);
  });

  it.each(['stopped', 'destroying', 'failed'])(
    'destroys a predecessor machine in state %s and creates a fresh one',
    async (state) => {
      fetchMock
        .mockResolvedValueOnce(json(409, { error: 'already_exists' }))
        .mockResolvedValueOnce(
          json(200, [{ id: 'm-old', name: 'encode-asset-1', state, config: { env: { CIO_JOB_TOKEN: 'token-new' } } }])
        )
        .mockResolvedValueOnce(json(200, {}))
        .mockResolvedValueOnce(json(200, { ok: true }))
        .mockResolvedValueOnce(json(200, { id: 'm-fresh' }));

      await expect(startEncoderMachine(JOB_ENV)).resolves.toBe('m-fresh');
      expect(callsTo(fetchMock, 'DELETE')).toHaveLength(1);
      expect(callsTo(fetchMock, 'DELETE')[0]).toContain('/machines/m-old?force=true');
    }
  );

  it('replaces a still-running machine that carries a previous attempt token', async () => {
    fetchMock
      .mockResolvedValueOnce(json(409, { error: 'already_exists' }))
      .mockResolvedValueOnce(
        json(200, [
          {
            id: 'm-old',
            name: 'encode-asset-1',
            state: 'started',
            config: { env: { CIO_JOB_TOKEN: 'token-old', CIO_JOB_ATTEMPT: '1' } }
          }
        ])
      )
      .mockResolvedValueOnce(json(200, {}))
      .mockResolvedValueOnce(json(200, { ok: true }))
      .mockResolvedValueOnce(json(200, { id: 'm-fresh' }));

    await expect(startEncoderMachine(JOB_ENV)).resolves.toBe('m-fresh');
    expect(callsTo(fetchMock, 'DELETE')).toHaveLength(1);
  });

  it('keeps a running machine started by a newer attempt than this dispatch', async () => {
    fetchMock.mockResolvedValueOnce(json(409, { error: 'already_exists' })).mockResolvedValueOnce(
      json(200, [
        {
          id: 'm-newer',
          name: 'encode-asset-1',
          state: 'started',
          config: { env: { CIO_JOB_TOKEN: 'token-newer', CIO_JOB_ATTEMPT: '3' } }
        }
      ])
    );

    await expect(startEncoderMachine(JOB_ENV)).resolves.toBe('m-newer');
    expect(callsTo(fetchMock, 'DELETE')).toEqual([]);
  });

  it('fails the dispatch when the replacement create is also rejected', async () => {
    fetchMock
      .mockResolvedValueOnce(json(409, { error: 'already_exists' }))
      .mockResolvedValueOnce(json(200, [{ id: 'm-old', name: 'encode-asset-1', state: 'stopped' }]))
      .mockResolvedValueOnce(json(200, {}))
      .mockResolvedValueOnce(json(200, { ok: true }))
      .mockResolvedValueOnce(json(409, { error: 'already_exists' }));

    await expect(startEncoderMachine(JOB_ENV)).rejects.toThrow(/Fly machine create failed \(409\)/);
  });
});
