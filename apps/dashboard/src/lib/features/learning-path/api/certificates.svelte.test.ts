import { beforeEach, describe, expect, it, vi } from 'vitest';

const { revokePost, reinstatePost, snackbarSuccess, snackbarError } = vi.hoisted(() => ({
  revokePost: vi.fn(),
  reinstatePost: vi.fn(),
  snackbarSuccess: vi.fn(),
  snackbarError: vi.fn()
}));

vi.mock('$features/ui/snackbar/store', () => ({
  snackbar: { success: snackbarSuccess, error: snackbarError }
}));

vi.mock('$lib/utils/services/api', () => ({
  BaseApiWithErrors: class {
    async execute({ requestFn }: { requestFn: () => Promise<{ json: () => Promise<unknown> }> }) {
      const response = await requestFn();
      const result = (await response.json()) as { success: boolean; data?: unknown };

      return result.success ? result : undefined;
    }
  },
  classroomio: {
    'learning-path': {
      ':pathId': {
        certificates: {
          ':certificateId': {
            revoke: { $post: revokePost },
            reinstate: { $post: reinstatePost }
          }
        }
      }
    }
  }
}));

import { pathCertificateApi } from './certificates.svelte';

const revokedCertificate = {
  id: 'cert-1',
  verifyCode: '7KQM4XH2',
  issuedAt: '2026-01-01T00:00:00.000Z',
  expiresAt: null,
  revokedAt: '2026-02-01T00:00:00.000Z'
};

function respondWith(body: unknown) {
  return { json: async () => body };
}

describe('pathCertificateApi mutations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the revoked certificate, not the response envelope', async () => {
    revokePost.mockResolvedValue(respondWith({ success: true, data: revokedCertificate }));

    await expect(pathCertificateApi.revoke('path-1', 'cert-1', 'Issued by mistake')).resolves.toEqual(
      revokedCertificate
    );
  });

  it('returns the reinstated certificate, not the response envelope', async () => {
    const reinstated = { ...revokedCertificate, revokedAt: null };
    reinstatePost.mockResolvedValue(respondWith({ success: true, data: reinstated }));

    await expect(pathCertificateApi.reinstate('path-1', 'cert-1')).resolves.toEqual(reinstated);
  });

  it('returns null when the request fails', async () => {
    revokePost.mockResolvedValue(respondWith({ success: false }));
    reinstatePost.mockResolvedValue(respondWith({ success: false }));

    await expect(pathCertificateApi.revoke('path-1', 'cert-1', 'x')).resolves.toBeNull();
    await expect(pathCertificateApi.reinstate('path-1', 'cert-1')).resolves.toBeNull();
    expect(pathCertificateApi.isMutating).toBe(false);
  });
});
