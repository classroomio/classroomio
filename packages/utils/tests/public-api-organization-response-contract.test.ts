import * as z from 'zod';
import { describe, expect, it } from 'vitest';

import { ZPublicApiOrganizationResponse } from '../src/validation/public-api';

const ORGANIZATION = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Acme Academy',
  siteName: 'acme',
  avatarUrl: null,
  theme: 'blue',
  planName: 'STARTER',
  studentLockAt: null,
  limits: {
    students: { used: 120, limit: 200 },
    teamMembers: { used: 2, limit: 2 },
    academies: { used: 1, limit: 1 },
    templates: { used: 4, limit: null },
    courses: { used: 3, limit: null },
    storageBytes: { used: 3 * 1024 ** 3, limit: 25 * 1024 ** 3 },
    transcriptionMinutes: { used: 12, limit: 60 }
  }
};

describe('public API organization response contract', () => {
  it('ZPublicApiOrganizationResponse keeps its published shape', () => {
    expect(z.toJSONSchema(ZPublicApiOrganizationResponse, { io: 'output', unrepresentable: 'any' })).toMatchSnapshot();
  });

  it('accepts an unlimited plan, where every limit is null', () => {
    const unlimited = {
      ...ORGANIZATION,
      planName: 'ENTERPRISE',
      limits: {
        students: { used: 9000, limit: null },
        teamMembers: { used: 40, limit: null },
        academies: { used: 3, limit: null },
        templates: { used: 0, limit: null },
        courses: { used: 0, limit: null },
        storageBytes: { used: 0, limit: null },
        transcriptionMinutes: { used: 0, limit: null }
      }
    };

    expect(ZPublicApiOrganizationResponse.parse(unlimited).limits.students.limit).toBeNull();
  });

  it('rejects a negative usage count', () => {
    const invalid = {
      ...ORGANIZATION,
      limits: { ...ORGANIZATION.limits, students: { used: -1, limit: 200 } }
    };

    expect(ZPublicApiOrganizationResponse.safeParse(invalid).success).toBe(false);
  });
});
