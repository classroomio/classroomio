import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listAccountOrgIdsFor: vi.fn(),
  listTranscriptionUsage: vi.fn(),
  listTranscriptionPurchases: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: {} }));
vi.mock('@cio/db/queries/limits', () => ({ listAccountOrgIdsFor: mocks.listAccountOrgIdsFor }));
vi.mock('@cio/db/queries/transcription', () => ({
  listTranscriptionUsage: mocks.listTranscriptionUsage,
  listTranscriptionPurchases: mocks.listTranscriptionPurchases
}));
vi.mock('@cio/core/services/organization/effective-limits', () => ({ getEffectiveOrgLimits: vi.fn() }));

import { getTranscriptionHistory } from '@cio/core/services/transcription/transcription-minutes';

const rootId = '11111111-1111-4111-8111-111111111111';
const childId = '22222222-2222-4222-8222-222222222222';

function rows(count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: index + 1 }));
}

describe('getTranscriptionHistory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listAccountOrgIdsFor.mockResolvedValue([rootId, childId]);
    mocks.listTranscriptionUsage.mockResolvedValue([]);
    mocks.listTranscriptionPurchases.mockResolvedValue([]);
  });

  it('reads the requested page and reports that more rows exist', async () => {
    mocks.listTranscriptionUsage.mockResolvedValue(rows(6));
    mocks.listTranscriptionPurchases.mockResolvedValue(rows(2));

    const history = await getTranscriptionHistory(rootId, { page: 3, limit: 5 });

    expect(mocks.listTranscriptionUsage).toHaveBeenCalledWith(rootId, { limit: 6, offset: 10 }, undefined);
    expect(history.usage).toHaveLength(5);
    expect(history.hasMoreUsage).toBe(true);
    expect(history.purchases).toHaveLength(2);
    expect(history.hasMorePurchases).toBe(false);
    expect(history.page).toBe(3);
  });

  it('shows the primary academy every academy on the account and its packs', async () => {
    await getTranscriptionHistory(rootId, { page: 1, limit: 20 });

    expect(mocks.listTranscriptionUsage).toHaveBeenCalledWith(rootId, expect.anything(), undefined);
    expect(mocks.listTranscriptionPurchases).toHaveBeenCalled();
  });

  it("shows a sibling academy only its own runs and none of the account's packs", async () => {
    mocks.listTranscriptionPurchases.mockResolvedValue(rows(3));

    const history = await getTranscriptionHistory(childId, { page: 1, limit: 20 });

    expect(mocks.listTranscriptionUsage).toHaveBeenCalledWith(rootId, expect.anything(), childId);
    expect(mocks.listTranscriptionPurchases).not.toHaveBeenCalled();
    expect(history.purchases).toEqual([]);
  });
});
