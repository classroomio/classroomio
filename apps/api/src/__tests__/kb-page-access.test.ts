import { describe, expect, it } from 'vitest';
import { ROLE } from '@cio/utils/constants/roles';
import type { KbPageListRow } from '@cio/db/queries/kb';
import { resolveKbPageAccess, resolveKbReaderScope, resolveKbSiteReaderScope } from '@api/services/kb/access';
import { addKbVerificationDays, kbPageReviewReasons } from '@api/services/kb/verification';

function makeKbPage(overrides: Partial<KbPageListRow> = {}): KbPageListRow {
  return {
    id: 'kb-page-1',
    organizationId: 'org-1',
    ownerId: 'owner-1',
    title: 'Test page',
    content: '',
    plainText: '',
    origin: 'organization',
    visibility: 'private',
    slug: null,
    isPinned: false,
    isTemplate: false,
    courseId: null,
    lessonId: null,
    videoAnchors: [],
    convertedCourseId: null,
    parentId: null,
    sortOrder: 0,
    coverImageUrl: null,
    icon: null,
    spaceId: null,
    status: 'draft',
    verifiedUntil: null,
    verifiedAt: null,
    verifiedBy: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    updatedBy: null,
    deletedAt: null,
    courseTitle: null,
    lessonTitle: null,
    ownerFullname: 'Owner',
    ownerAvatarUrl: null,
    spaceName: null,
    spaceIcon: null,
    spaceVisibility: null,
    ...overrides
  };
}

describe('resolveKbPageAccess', () => {
  it('allows owners to read and write', () => {
    const kbPage = makeKbPage({ ownerId: 'user-1' });

    expect(
      resolveKbPageAccess({
        kbPage,
        organizationId: 'org-1',
        userId: 'user-1',
        roleId: ROLE.STUDENT
      })
    ).toEqual({ canRead: true, canWrite: true });
  });

  it('allows admins to write team pages they do not own', () => {
    const kbPage = makeKbPage({ ownerId: 'owner-1', visibility: 'team' });

    expect(
      resolveKbPageAccess({
        kbPage,
        organizationId: 'org-1',
        userId: 'admin-1',
        roleId: ROLE.ADMIN
      })
    ).toEqual({ canRead: true, canWrite: true });
  });

  it('allows students to read but not write published pages in a members space', () => {
    const kbPage = makeKbPage({
      ownerId: 'owner-1',
      visibility: 'team',
      spaceId: 'space-1',
      spaceVisibility: 'members',
      status: 'published'
    });

    expect(
      resolveKbPageAccess({
        kbPage,
        organizationId: 'org-1',
        userId: 'student-1',
        roleId: ROLE.STUDENT
      })
    ).toEqual({ canRead: true, canWrite: false });
  });

  it('keeps team write access when a page is published to anyone', () => {
    const kbPage = makeKbPage({
      ownerId: 'owner-1',
      visibility: 'team',
      spaceId: 'space-1',
      spaceVisibility: 'anyone',
      status: 'published'
    });

    expect(
      resolveKbPageAccess({
        kbPage,
        organizationId: 'org-1',
        userId: 'tutor-1',
        roleId: ROLE.TUTOR
      })
    ).toEqual({ canRead: true, canWrite: true });
    expect(
      resolveKbPageAccess({
        kbPage,
        organizationId: 'org-1',
        userId: 'student-1',
        roleId: ROLE.STUDENT
      })
    ).toEqual({ canRead: true, canWrite: false });
  });

  it('allows share write grants for non-owners', () => {
    const kbPage = makeKbPage({ ownerId: 'owner-1', visibility: 'private' });

    expect(
      resolveKbPageAccess({
        kbPage,
        organizationId: 'org-1',
        userId: 'collaborator-1',
        roleId: ROLE.STUDENT,
        sharePermission: 'write'
      })
    ).toEqual({ canRead: true, canWrite: true });
  });

  it('denies access for unrelated users on private pages', () => {
    const kbPage = makeKbPage({ ownerId: 'owner-1', visibility: 'private' });

    expect(
      resolveKbPageAccess({
        kbPage,
        organizationId: 'org-1',
        userId: 'stranger-1',
        roleId: ROLE.STUDENT
      })
    ).toEqual({ canRead: false, canWrite: false });
  });

  it('hides pages in a team-only space from students even when published', () => {
    const kbPage = makeKbPage({
      ownerId: 'owner-1',
      visibility: 'team',
      spaceId: 'space-1',
      spaceVisibility: 'team',
      status: 'published'
    });

    expect(resolveKbPageAccess({ kbPage, organizationId: 'org-1', userId: 'student-1', roleId: ROLE.STUDENT })).toEqual(
      { canRead: false, canWrite: false }
    );
    expect(resolveKbPageAccess({ kbPage, organizationId: 'org-1', userId: 'tutor-1', roleId: ROLE.TUTOR })).toEqual({
      canRead: true,
      canWrite: true
    });
  });

  it('shows drafts only to the team', () => {
    const kbPage = makeKbPage({
      ownerId: 'owner-1',
      visibility: 'team',
      spaceId: 'space-1',
      spaceVisibility: 'anyone',
      status: 'draft'
    });

    expect(resolveKbPageAccess({ kbPage, organizationId: 'org-1', userId: 'student-1', roleId: ROLE.STUDENT })).toEqual(
      { canRead: false, canWrite: false }
    );
    expect(resolveKbPageAccess({ kbPage, organizationId: 'org-1', userId: 'admin-1', roleId: ROLE.ADMIN })).toEqual({
      canRead: true,
      canWrite: true
    });
  });

  it('denies a team member of another organization', () => {
    const kbPage = makeKbPage({
      ownerId: 'owner-1',
      visibility: 'team',
      spaceId: 'space-1',
      spaceVisibility: 'anyone',
      status: 'published'
    });

    expect(resolveKbPageAccess({ kbPage, organizationId: 'org-2', userId: 'admin-2', roleId: ROLE.ADMIN })).toEqual({
      canRead: false,
      canWrite: false
    });
  });
});

describe('kb reader scope', () => {
  it('maps roles to reader scopes', () => {
    expect(resolveKbReaderScope(undefined)).toBe('anonymous');
    expect(resolveKbReaderScope(ROLE.STUDENT)).toBe('member');
    expect(resolveKbReaderScope(ROLE.TUTOR)).toBe('team');
    expect(resolveKbReaderScope(ROLE.ADMIN)).toBe('team');
  });

  it('caps help-site reads at members, so team-only pages and drafts never reach the help site', () => {
    expect(resolveKbSiteReaderScope(undefined)).toBe('anonymous');
    expect(resolveKbSiteReaderScope(ROLE.STUDENT)).toBe('member');
    expect(resolveKbSiteReaderScope(ROLE.ADMIN)).toBe('member');
  });
});

describe('kb page verification', () => {
  const now = new Date('2026-06-01T12:00:00.000Z');

  it('verifies for whole days from now', () => {
    expect(addKbVerificationDays(now, 30).toISOString()).toBe('2026-07-01T12:00:00.000Z');
    expect(addKbVerificationDays(now, 180).toISOString()).toBe('2026-11-28T12:00:00.000Z');
  });

  it('needs review only once verification has expired', () => {
    expect(kbPageReviewReasons({ verifiedUntil: null }, now)).toEqual([]);
    expect(kbPageReviewReasons({ verifiedUntil: '2026-06-02T00:00:00.000Z' }, now)).toEqual([]);
    expect(kbPageReviewReasons({ verifiedUntil: '2026-05-28T00:00:00.000Z' }, now)).toEqual([
      { kind: 'verification_expired', since: '2026-05-28T00:00:00.000Z' }
    ]);
  });
});

describe('kb space management', () => {
  it('rejects students before touching any space', async () => {
    const { createKbSpaceService, updateKbSpaceService, reorderKbSpacesService } = await import(
      '@api/services/kb/spaces'
    );

    await expect(
      createKbSpaceService('org-1', 'student-1', ROLE.STUDENT, { name: 'Help', visibility: 'anyone' })
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      updateKbSpaceService('org-1', ROLE.STUDENT, 'space-1', { visibility: 'anyone' })
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(reorderKbSpacesService('org-1', ROLE.STUDENT, { spaceIds: ['space-1'] })).rejects.toMatchObject({
      statusCode: 403
    });
  });
});
