import { describe, expect, it } from 'vitest';
import {
  ZPluginApiCohortMetadata,
  ZPluginApiCourseEnrollment,
  ZPluginApiError,
  ZPluginApiGrade,
  ZPluginApiOrganizationMember,
  ZPluginApiSubmissionListResponse,
  ZPluginManifest
} from '../src/validation/plugin';

const timestamp = '2026-11-28T12:00:00.000Z';

describe('plugin public API contracts', () => {
  it('accepts the active Tier 2 capability scopes in manifests', () => {
    const result = ZPluginManifest.safeParse({
      manifestVersion: 1,
      id: 'com.example.reporting',
      name: 'Reporting',
      version: '1.0.0',
      publisher: 'Example',
      description: 'Provides organization and course reporting tools.',
      engines: { classroomio: '>=2.0.0', pluginApi: '2026-10-08' },
      permissions: {
        required: [
          'organization.members:read',
          'course.enrollment:read',
          'submission:read',
          'grade:read',
          'cohort.metadata:read',
          'cohort.membership:read',
          'analytics.summary:read'
        ]
      },
      dataPolicy: { storesCustomerData: false, retentionAfterUninstallDays: 0 }
    });

    expect(result.success).toBe(true);
  });

  it('requires the documented member and enrollment identity fields', () => {
    const organizationMember = {
      id: '11111111-1111-4111-8111-111111111111',
      profileId: '11111111-1111-4111-8111-111111111111',
      displayName: 'Ada Lovelace',
      avatarUrl: null,
      role: 'admin',
      status: 'ACTIVE',
      lastActiveAt: null,
      joinedAt: timestamp
    };
    const courseEnrollment = {
      id: '22222222-2222-4222-8222-222222222222',
      courseId: '33333333-3333-4333-8333-333333333333',
      profileId: '11111111-1111-4111-8111-111111111111',
      displayName: 'Ada Lovelace',
      avatarUrl: null,
      role: 'student',
      status: 'active',
      enrolledAt: timestamp,
      completedAt: null
    };

    expect(ZPluginApiOrganizationMember.safeParse(organizationMember).success).toBe(true);
    expect(ZPluginApiOrganizationMember.safeParse({ ...organizationMember, email: 'ada@example.com' }).success).toBe(
      false
    );
    expect(ZPluginApiCourseEnrollment.safeParse(courseEnrollment).success).toBe(true);
    expect(ZPluginApiCourseEnrollment.safeParse({ ...courseEnrollment, displayName: undefined }).success).toBe(false);
  });

  it('represents pending grades and cohort states without inventing values', () => {
    const grade = {
      submissionId: '44444444-4444-4444-8444-444444444444',
      courseId: '33333333-3333-4333-8333-333333333333',
      exerciseId: '55555555-5555-4555-8555-555555555555',
      profileId: '11111111-1111-4111-8111-111111111111',
      total: 0,
      maxPoints: 10,
      gradingState: 'queued',
      overallStatus: 'manual_required',
      gradedAt: null,
      questionScores: [{ questionId: '77777777-7777-4777-8777-777777777777', points: 0, maxPoints: 10 }]
    };
    const cohort = {
      id: '66666666-6666-4666-8666-666666666666',
      name: 'Fall cohort',
      description: null,
      coverImage: null,
      status: 'INACTIVE',
      courseCount: 2,
      memberCount: 20,
      createdAt: timestamp,
      updatedAt: timestamp
    };

    expect(ZPluginApiGrade.safeParse(grade).success).toBe(true);
    expect(
      ZPluginApiGrade.safeParse({
        ...grade,
        questionScores: [{ questionId: '1', points: 0, maxPoints: 10 }]
      }).success
    ).toBe(false);
    expect(ZPluginApiCohortMetadata.safeParse(cohort).success).toBe(true);
    expect(ZPluginApiCohortMetadata.safeParse({ ...cohort, status: 'UNKNOWN' }).success).toBe(false);
  });

  it('matches the hosted route response envelopes', () => {
    const success = {
      success: true,
      data: { items: [], nextCursor: null }
    };
    const error = {
      success: false,
      error: 'Forbidden',
      code: 'FORBIDDEN'
    };

    expect(ZPluginApiSubmissionListResponse.safeParse(success).success).toBe(true);
    expect(ZPluginApiError.safeParse(error).success).toBe(true);
  });
});
