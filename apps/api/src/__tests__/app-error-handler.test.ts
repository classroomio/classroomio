import { beforeEach, describe, expect, it, vi } from 'vitest';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { Hono } from 'hono';

vi.mock('@sentry/node', () => ({ captureException: vi.fn() }));

import * as Sentry from '@sentry/node';
import { handleAppError } from '@api/utils/app-error-handler';

function buildApp() {
  return new Hono()
    .post('/validated', zValidator('json', z.object({ name: z.string() })), (c) => c.json({ ok: true }))
    .post('/public-api/v1/validated', zValidator('json', z.object({ name: z.string() })), (c) => c.json({ ok: true }))
    .get('/boom', () => {
      throw new Error('boom');
    })
    .onError(handleAppError);
}

function postJson(app: ReturnType<typeof buildApp>, path: string, body: string) {
  return app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
}

describe('handleAppError', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('answers a malformed JSON body with 400 and does not report it', async () => {
    const response = await postJson(buildApp(), '/validated', '{bad');

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      success: false,
      error: 'Malformed JSON in request body',
      code: 'VALIDATION_ERROR'
    });
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('answers a malformed JSON body on a public API route with 400', async () => {
    const response = await postJson(buildApp(), '/public-api/v1/validated', '{bad');

    expect(response.status).toBe(400);
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('reports unexpected errors and answers 500', async () => {
    const response = await buildApp().request('/boom');

    expect(response.status).toBe(500);
    expect(Sentry.captureException).toHaveBeenCalledOnce();
  });
});
