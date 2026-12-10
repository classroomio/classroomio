import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The printed certificate ID is the lookup key of the public verify route, so
 * issuance must mint a random sequence long enough that it cannot be enumerated.
 */

const { state } = vi.hoisted(() => ({
  state: { inserted: [] as Array<Record<string, unknown>>, takenCodeLookups: 0, lookups: 0 }
}));

vi.mock('@db/drizzle', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: async () => {
          state.lookups += 1;
          const taken = state.takenCodeLookups > 0;

          if (taken) state.takenCodeLookups -= 1;

          return [{ count: taken ? 1 : 0 }];
        }
      })
    }),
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
  profileId: 'profile-1'
};

describe('issueLearningPathCertificate id', () => {
  beforeEach(() => {
    state.inserted = [];
    state.takenCodeLookups = 0;
    state.lookups = 0;
  });

  it('mints an 8 character verify code from the shared alphabet', async () => {
    await issueLearningPathCertificate(baseInput);

    expect(state.inserted[0].verifyCode as string).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
  });

  it('draws a fresh verify code when one is already taken by a course or path certificate', async () => {
    state.takenCodeLookups = 1;

    await issueLearningPathCertificate(baseInput);

    expect(state.inserted).toHaveLength(1);
    expect(state.lookups).toBe(4);
  });

  it('sets expiresAt from the path validity months and leaves it null otherwise', async () => {
    await issueLearningPathCertificate({ ...baseInput, expiresAfterMonths: 12 });
    await issueLearningPathCertificate(baseInput);

    const [expiring, permanent] = state.inserted;
    const issuedAt = new Date(expiring.issuedAt as string);
    const expectedExpiry = new Date(issuedAt);
    expectedExpiry.setMonth(expectedExpiry.getMonth() + 12);

    expect(expiring.expiresAt).toBe(expectedExpiry.toISOString());
    expect(permanent.expiresAt).toBeNull();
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
