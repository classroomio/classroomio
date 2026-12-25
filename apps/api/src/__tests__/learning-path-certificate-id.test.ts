import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The printed certificate ID is the lookup key of the public verify route, so
 * issuance must mint a random sequence long enough that it cannot be enumerated.
 */

const { state } = vi.hoisted(() => ({ state: { inserted: [] as Array<Record<string, unknown>> } }));

vi.mock('@db/drizzle', () => ({
  db: {
    insert: () => ({
      values: (payload: Record<string, unknown>) => {
        state.inserted.push(payload);

        return {
          onConflictDoNothing: () => ({ returning: async () => [{ ...payload, id: 'issue-1' }] })
        };
      }
    })
  }
}));

import { issueLearningPathCertificate } from '@cio/db/queries/learning-path/certificate';

const baseInput = {
  learningPathId: 'path-1',
  learningPathMemberId: '8a4f6c1e-0000-4000-8000-00000000abcd',
  profileId: 'profile-1',
  title: 'Path'
};

describe('issueLearningPathCertificate id', () => {
  beforeEach(() => {
    state.inserted = [];
  });

  it('mints a 20 character random sequence for the default format', async () => {
    await issueLearningPathCertificate(baseInput);
    await issueLearningPathCertificate(baseInput);

    const [first, second] = state.inserted.map((row) => row.certificateId as string);

    expect(first).toMatch(/^N° [0-9A-F]{20}$/);
    expect(second).toMatch(/^N° [0-9A-F]{20}$/);
    expect(first).not.toBe(second);
  });

  it('does not derive the sequence from the member id', async () => {
    await issueLearningPathCertificate(baseInput);

    expect(state.inserted[0].certificateId as string).not.toContain('ABCD');
  });

  it('appends the random sequence when the format has no {seq}', async () => {
    await issueLearningPathCertificate({ ...baseInput, idFormat: 'CERT-{year}' });

    expect(state.inserted[0].certificateId as string).toMatch(/^CERT-\d{4}-[0-9A-F]{20}$/);
  });
});
