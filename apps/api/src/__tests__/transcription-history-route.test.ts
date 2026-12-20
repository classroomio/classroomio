import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getTranscriptionHistory: vi.fn(),
  getOrganizationMemberRoleId: vi.fn()
}));

vi.mock('@cio/core/services/transcription/transcription-minutes', () => ({
  getTranscriptionSummary: vi.fn(),
  setTranscriptionEnabled: vi.fn(),
  getTranscriptionHistory: mocks.getTranscriptionHistory
}));

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationMemberRoleId: mocks.getOrganizationMemberRoleId
}));

import type { Context, Next } from 'hono';

import { Hono } from '@api/utils/hono';
import { v1TranscriptionRouter } from '@api/routes/v1/organization/transcription';

const orgId = '11111111-1111-4111-8111-111111111111';
const actorId = '22222222-2222-4222-8222-222222222222';

function appFor(role: number) {
  mocks.getOrganizationMemberRoleId.mockResolvedValue(role);

  return new Hono()
    .use('*', async (c: Context, next: Next) => {
      c.set('orgId' as never, orgId as never);
      c.set('actorId' as never, actorId as never);
      await next();
    })
    .route('/', v1TranscriptionRouter);
}

function get(role: number) {
  return appFor(role).request('/history');
}

const history = {
  usage: [
    {
      id: 1,
      orgId,
      orgName: 'Brightpath Academy',
      assetId: null,
      assetTitle: 'Live workshop recording',
      triggeredByName: 'Video Admin',
      durationSeconds: 3_300,
      minutes: 55,
      allowanceMinutes: 55,
      purchasedMinutes: 0,
      unpaidMinutes: 0,
      createdAt: '2026-12-19T10:00:00.000Z'
    }
  ],
  purchases: []
};

describe('GET /v1/organization/transcription/history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getTranscriptionHistory.mockResolvedValue(history);
  });

  it('returns the account history to an organization admin', async () => {
    const response = await get(1);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: history });
  });

  it('rejects an actor who is not an organization admin', async () => {
    const response = await get(3);

    expect(response.status).toBe(403);
    expect(mocks.getTranscriptionHistory).not.toHaveBeenCalled();
  });
});
