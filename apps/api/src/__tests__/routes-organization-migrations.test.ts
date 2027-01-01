import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assertPublicApiAllowed: vi.fn(),
  createMigrationUploadService: vi.fn(),
  rateLimits: [] as Array<{ maxRequests: (c: unknown) => number; keyGenerator: (c: unknown) => string }>
}));

vi.mock('@api/services/organization/automation-usage', () => ({
  assertPublicApiAllowed: mocks.assertPublicApiAllowed
}));
vi.mock('@api/services/v1/migrations', () => ({
  addMigrationStudentsService: vi.fn(),
  cancelMigrationService: vi.fn(),
  createMigrationService: vi.fn(),
  createMigrationUploadService: mocks.createMigrationUploadService,
  getMigrationService: vi.fn(),
  launchMigrationService: vi.fn(),
  listMigrationMappingsService: vi.fn(),
  listMigrationsService: vi.fn(),
  startMigrationService: vi.fn()
}));
vi.mock('@api/middlewares/rate-limiter', () => ({
  createRateLimiter: (options: (typeof mocks.rateLimits)[number]) => {
    mocks.rateLimits.push(options);
    return async (_context: unknown, next: () => Promise<void>) => next();
  }
}));

import { ROLE } from '@cio/utils/constants';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { organizationMigrationsRouter } from '@api/routes/organization/migrations';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG_ID = '22222222-2222-4222-8222-222222222222';
const ACTOR_ID = '33333333-3333-4333-8333-333333333333';
const uploadRequest = {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'cio-org-id': ORG_ID },
  body: JSON.stringify({ fileName: 'courses.mbz', fileSize: 1024 })
};

function buildApp(orgRoles: Record<string, number>) {
  return new Hono()
    .use('*', async (context, next) => {
      context.set('user', { id: ACTOR_ID } as never);
      context.set('session', {} as never);
      context.set('orgRoles', orgRoles);

      await next();
    })
    .route('/organization/migrations', organizationMigrationsRouter);
}

describe('organization migration session boundary', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.assertPublicApiAllowed.mockResolvedValue('PRO');
    mocks.createMigrationUploadService.mockResolvedValue({ uploadId: 'upload-1', uploadUrl: 'https://upload.test' });
  });

  it('lets an eligible org admin create an upload using verified org and session actor', async () => {
    const response = await buildApp({ [ORG_ID]: ROLE.ADMIN }).request(
      '/organization/migrations/uploads',
      uploadRequest
    );

    expect(response.status).toBe(201);
    expect(mocks.assertPublicApiAllowed).toHaveBeenCalledWith(ORG_ID);
    expect(mocks.createMigrationUploadService).toHaveBeenCalledWith(ORG_ID, ACTOR_ID, {
      fileName: 'courses.mbz',
      fileSize: 1024
    });
  });

  it.each([
    ['a member', { [ORG_ID]: ROLE.STUDENT }],
    ['a user whose admin role is in another organization', { [OTHER_ORG_ID]: ROLE.ADMIN }]
  ])('rejects %s before the plan check or upload service', async (_label, orgRoles) => {
    const response = await buildApp(orgRoles).request('/organization/migrations/uploads', uploadRequest);

    expect(response.status).toBe(403);
    expect(mocks.assertPublicApiAllowed).not.toHaveBeenCalled();
    expect(mocks.createMigrationUploadService).not.toHaveBeenCalled();
  });

  it('rejects an org admin when the organization plan is ineligible', async () => {
    mocks.assertPublicApiAllowed.mockRejectedValue(new AppError('Upgrade required', ErrorCodes.UPGRADE_REQUIRED, 403));

    const response = await buildApp({ [ORG_ID]: ROLE.ADMIN }).request(
      '/organization/migrations/uploads',
      uploadRequest
    );

    expect(response.status).toBe(403);
    expect(mocks.createMigrationUploadService).not.toHaveBeenCalled();
  });

  it('gives status reads their own, larger limit, so following an import never uses up the limit on changes', () => {
    const [limit] = mocks.rateLimits;
    const request = (method: string) => ({ req: { method, header: () => ORG_ID }, get: () => ({ id: ACTOR_ID }) });

    expect(limit!.maxRequests(request('GET'))).toBe(120);
    expect(limit!.maxRequests(request('POST'))).toBe(30);
    expect(limit!.keyGenerator(request('GET'))).not.toBe(limit!.keyGenerator(request('POST')));
  });
});
