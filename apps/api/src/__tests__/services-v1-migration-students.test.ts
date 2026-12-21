import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assertAutomationActor: vi.fn(),
  assertOrgAdmin: vi.fn(),
  deleteFromS3: vi.fn(),
  getMigrationRun: vi.fn(),
  getRemainingStudentSeats: vi.fn(),
  getStorageConfig: vi.fn(),
  isOrgOnPaidPlan: vi.fn(),
  listMigrationRunUploads: vi.fn(),
  planMigration: vi.fn(),
  readMigrationPackage: vi.fn(),
  storeMigrationPackage: vi.fn(),
  updateMigrationRun: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: vi.fn() } }));
vi.mock('@cio/db/queries/migration', () => ({
  claimMigrationUploads: vi.fn(),
  countMigrationRuns: vi.fn(),
  createMigrationRun: vi.fn(),
  createMigrationUpload: vi.fn(),
  getMigrationRun: mocks.getMigrationRun,
  getMigrationRunByIdempotencyKey: vi.fn(),
  getMigrationUploads: vi.fn(),
  listMigrationRunUploads: mocks.listMigrationRunUploads,
  listMigrationRuns: vi.fn(),
  listMigrationSourceMaps: vi.fn(),
  requestMigrationRunCancel: vi.fn(),
  updateMigrationRun: mocks.updateMigrationRun
}));
vi.mock('@cio/core/config/storage', () => ({ getStorageConfig: mocks.getStorageConfig }));
vi.mock('@cio/core/config/upload-limits', () => ({ getUploadLimits: vi.fn() }));
vi.mock('@cio/core/services/agent/usage', () => ({ isOrgOnPaidPlan: mocks.isOrgOnPaidPlan }));
vi.mock('@cio/core/services/migration/package-storage', () => ({
  migrationUploadKey: vi.fn(),
  readMigrationPackage: mocks.readMigrationPackage,
  storeMigrationPackage: mocks.storeMigrationPackage
}));
vi.mock('@cio/core/services/migration/plan', () => ({ planMigration: mocks.planMigration }));
vi.mock('@cio/core/utils/s3', () => ({
  deleteFromS3: mocks.deleteFromS3,
  generateUploadPresignedUrl: vi.fn(),
  headS3ObjectSize: vi.fn()
}));
vi.mock('@cio/jobs', () => ({
  enqueueMigrationAnalysis: vi.fn(),
  enqueueMigrationLaunch: vi.fn(),
  enqueueMigrationRun: vi.fn()
}));
vi.mock('@api/services/organization/student-limit', () => ({
  getRemainingStudentSeats: mocks.getRemainingStudentSeats
}));
vi.mock('@api/services/v1/shared', () => ({
  assertAutomationActor: mocks.assertAutomationActor,
  assertOrgAdmin: mocks.assertOrgAdmin,
  toPublicApiPagination: vi.fn()
}));

import { addMigrationStudentsService } from '@api/services/v1/migrations';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '22222222-2222-4222-8222-222222222222';
const RUN_ID = '33333333-3333-4333-8333-333333333333';
const PACKAGE_KEY = 'migration/old-package.json';
const NEW_PACKAGE_KEY = 'migration/new-package.json';
const basePackage = {
  formatVersion: 1,
  source: { system: 'moodle' },
  courses: [
    {
      sourceId: 'course-1',
      title: 'Biology',
      description: '',
      sections: [],
      lessons: [],
      exercises: []
    }
  ],
  students: [],
  skipped: []
};
const baseRun = {
  id: RUN_ID,
  organizationId: ORG_ID,
  status: 'ANALYZED',
  launchStatus: 'NOT_LAUNCHED',
  packageStorageKey: PACKAGE_KEY,
  plan: null,
  report: null,
  error: null
};
const plan = {
  courses: [
    {
      sourceId: 'course-1',
      title: 'Biology',
      action: 'create',
      counts: { created: 1, updated: 0, unchanged: 0 },
      failedItems: [],
      warnings: []
    }
  ],
  students: { total: 1, staged: 1, invalid: [], newSeats: 1, seatsAvailable: 0 },
  warnings: [],
  skipped: []
};
const student = {
  sourceId: 'student-1',
  email: 'student@example.com',
  name: 'Student',
  enrollments: [{ courseSourceId: 'course-1' }]
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.assertAutomationActor.mockImplementation(() => undefined);
  mocks.assertOrgAdmin.mockResolvedValue(undefined);
  mocks.deleteFromS3.mockResolvedValue({ success: true });
  mocks.getMigrationRun.mockResolvedValue(baseRun);
  mocks.getRemainingStudentSeats.mockResolvedValue(0);
  mocks.getStorageConfig.mockReturnValue({ bucketDocuments: 'documents' });
  mocks.isOrgOnPaidPlan.mockResolvedValue(true);
  mocks.listMigrationRunUploads.mockResolvedValue([]);
  mocks.planMigration.mockResolvedValue(plan);
  mocks.readMigrationPackage.mockResolvedValue(basePackage);
  mocks.storeMigrationPackage.mockResolvedValue(NEW_PACKAGE_KEY);
});

describe('addMigrationStudentsService', () => {
  it('adds students, replans seats, and compare-and-swaps the stored package', async () => {
    const updatedRun = { ...baseRun, packageStorageKey: NEW_PACKAGE_KEY, plan };
    mocks.updateMigrationRun.mockResolvedValue(updatedRun);

    const result = await addMigrationStudentsService(
      ORG_ID,
      ACTOR_ID,
      { migrationId: RUN_ID },
      { students: [student] }
    );

    expect(mocks.assertOrgAdmin).toHaveBeenCalledWith(ORG_ID, ACTOR_ID);
    expect(mocks.storeMigrationPackage).toHaveBeenCalledWith(ORG_ID, RUN_ID, {
      ...basePackage,
      students: [student]
    });
    expect(mocks.updateMigrationRun).toHaveBeenCalledWith(
      ORG_ID,
      RUN_ID,
      { packageStorageKey: NEW_PACKAGE_KEY, plan },
      { from: ['ANALYZED'], expectedPackageStorageKey: PACKAGE_KEY }
    );
    expect(mocks.deleteFromS3).toHaveBeenCalledWith({ Bucket: 'documents', Key: PACKAGE_KEY });
    expect(result.plan).toEqual(plan);
  });

  it('does not append an exact retry of a student already in the package', async () => {
    mocks.getMigrationRun.mockResolvedValue({ ...baseRun, plan });
    mocks.readMigrationPackage.mockResolvedValue({ ...basePackage, students: [student] });

    const result = await addMigrationStudentsService(
      ORG_ID,
      ACTOR_ID,
      { migrationId: RUN_ID },
      { students: [student] }
    );

    expect(mocks.storeMigrationPackage).not.toHaveBeenCalled();
    expect(mocks.updateMigrationRun).not.toHaveBeenCalled();
    expect(result.id).toBe(RUN_ID);
  });

  it('cleans up the replacement package and returns conflict when the run changed concurrently', async () => {
    mocks.updateMigrationRun.mockResolvedValue(null);

    await expect(
      addMigrationStudentsService(ORG_ID, ACTOR_ID, { migrationId: RUN_ID }, { students: [student] })
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(mocks.deleteFromS3).toHaveBeenCalledWith({ Bucket: 'documents', Key: NEW_PACKAGE_KEY });
  });
});
