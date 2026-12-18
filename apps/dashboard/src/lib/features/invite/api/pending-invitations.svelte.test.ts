import { beforeEach, describe, expect, it, vi } from 'vitest';

const { acceptCourseInvite } = vi.hoisted(() => ({ acceptCourseInvite: vi.fn() }));

vi.mock('$lib/utils/services/api', () => {
  class BaseApiWithErrors {
    isLoading = false;
    error: string | null = null;
    errors: Record<string, string> = {};

    async execute({
      requestFn,
      onSuccess,
      onError
    }: {
      requestFn: () => Promise<{ json: () => Promise<{ success: boolean }> }>;
      onSuccess?: (result: unknown) => void;
      onError?: (result: unknown) => void;
    }) {
      const response = await requestFn();
      const result = await response.json();
      if (result.success) {
        onSuccess?.(result);

        return result;
      }
      onError?.(result);

      return undefined;
    }
  }

  return {
    BaseApiWithErrors,
    classroomio: {
      invite: {
        organization: {},
        student: { ':inviteId': { 'accept-by-id': { $post: acceptCourseInvite } } }
      }
    }
  };
});

vi.mock('$lib/utils/services/auth/client', () => ({ authClient: {} }));
vi.mock('$lib/utils/store/user', () => ({
  profile: {
    subscribe(run: (value: { isEmailVerified: boolean }) => void) {
      run({ isEmailVerified: true });

      return () => {};
    }
  }
}));
vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { error: vi.fn(), success: vi.fn() } }));

import { pendingInvitationsApi } from './pending-invitations.svelte';
import type { PendingInvitationGroup } from '../utils/types';

function courseInviteGroup(organizationId: string): PendingInvitationGroup {
  return {
    organization: { id: organizationId, name: 'Acme', siteName: 'acme' },
    orgInvite: null,
    courses: [{ courseId: 'course-1', title: 'Course 1', inviteId: `invite-${organizationId}` }],
    cohorts: []
  } as unknown as PendingInvitationGroup;
}

beforeEach(() => {
  acceptCourseInvite.mockReset();
  vi.stubGlobal('localStorage', { setItem: vi.fn() });
});

describe('pendingInvitationsApi.joinOrg', () => {
  it('bumps the join generation after a successful join, so learner feeds reload', async () => {
    acceptCourseInvite.mockResolvedValue({
      json: async () => ({ success: true, data: { fulfilled: { courses: [{ id: 'course-1', title: 'Course 1' }] } } })
    });
    const before = pendingInvitationsApi.joinGeneration;

    const joined = await pendingInvitationsApi.joinOrg(courseInviteGroup('org-joined'));

    expect(joined?.organizationId).toBe('org-joined');
    expect(pendingInvitationsApi.joinGeneration).toBe(before + 1);
  });

  it('keeps the join generation when the join fails', async () => {
    acceptCourseInvite.mockResolvedValue({ json: async () => ({ success: false }) });
    const before = pendingInvitationsApi.joinGeneration;

    const joined = await pendingInvitationsApi.joinOrg(courseInviteGroup('org-failed'));

    expect(joined).toBeNull();
    expect(pendingInvitationsApi.joinGeneration).toBe(before);
  });
});
