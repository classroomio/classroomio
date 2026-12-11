import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const tx = { id: 'tx' };

  return {
    tx,
    db: { transaction: vi.fn((callback: (client: typeof tx) => unknown) => callback(tx)) },
    lockOrgLearningPathOrder: vi.fn(),
    getOrgLearningPathOrderCandidates: vi.fn(),
    setOrgLearningPathDisplayOrder: vi.fn()
  };
});

vi.mock('@cio/db/drizzle', () => ({ db: mocks.db }));
vi.mock('@cio/db/queries/learning-path', () => ({
  lockOrgLearningPathOrder: mocks.lockOrgLearningPathOrder,
  getOrgLearningPathOrderCandidates: mocks.getOrgLearningPathOrderCandidates,
  setOrgLearningPathDisplayOrder: mocks.setOrgLearningPathDisplayOrder
}));

import { reorderOrgLearningPaths } from '../featured-order';

const ORG_ID = 'org-1';
const PATH_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_PATH_ID = '22222222-2222-4222-8222-222222222222';

const featurable = (id: string) => ({ id, isPublished: true, isPrivate: false, status: 'ACTIVE' });

describe('reorderOrgLearningPaths', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.db.transaction.mockImplementation((callback) => callback(mocks.tx));
  });

  it('locks, checks and writes the order in one transaction, returning the ids by position', async () => {
    mocks.getOrgLearningPathOrderCandidates.mockResolvedValue([featurable(PATH_ID), featurable(OTHER_PATH_ID)]);
    const orders = [
      { id: PATH_ID, order: 1 },
      { id: OTHER_PATH_ID, order: 0 }
    ];

    const result = await reorderOrgLearningPaths(ORG_ID, orders);

    expect(result).toEqual({ learningPathIds: [OTHER_PATH_ID, PATH_ID] });
    expect(mocks.lockOrgLearningPathOrder).toHaveBeenCalledWith(ORG_ID, mocks.tx);
    expect(mocks.getOrgLearningPathOrderCandidates).toHaveBeenCalledWith(ORG_ID, [PATH_ID, OTHER_PATH_ID], mocks.tx);
    expect(mocks.setOrgLearningPathDisplayOrder).toHaveBeenCalledWith(ORG_ID, orders, mocks.tx);
  });

  it('clears the curation for an empty list', async () => {
    mocks.getOrgLearningPathOrderCandidates.mockResolvedValue([]);

    await expect(reorderOrgLearningPaths(ORG_ID, [])).resolves.toEqual({ learningPathIds: [] });
    expect(mocks.setOrgLearningPathDisplayOrder).toHaveBeenCalledWith(ORG_ID, [], mocks.tx);
  });

  it('rejects a path of another organization with 404 and writes nothing', async () => {
    mocks.getOrgLearningPathOrderCandidates.mockResolvedValue([]);

    await expect(reorderOrgLearningPaths(ORG_ID, [{ id: PATH_ID, order: 0 }])).rejects.toMatchObject({
      statusCode: 404
    });
    expect(mocks.setOrgLearningPathDisplayOrder).not.toHaveBeenCalled();
  });

  it.each([
    ['an unpublished path', { isPublished: false }, /not published/],
    ['an archived path', { status: 'ARCHIVED' }, /not published/],
    ['a private path', { isPrivate: true }, /private/]
  ])('rejects %s with 400 and writes nothing', async (_label, override, message) => {
    mocks.getOrgLearningPathOrderCandidates.mockResolvedValue([{ ...featurable(PATH_ID), ...override }]);

    await expect(reorderOrgLearningPaths(ORG_ID, [{ id: PATH_ID, order: 0 }])).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(message)
    });
    expect(mocks.setOrgLearningPathDisplayOrder).not.toHaveBeenCalled();
  });
});
