import { describe, expect, it } from 'vitest';
import { ROLE } from '@cio/utils/constants/roles';
import type { KbPageListRow } from '@cio/db/queries/kb';
import { resolveKbPageAccess } from '@api/services/kb/access';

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
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    courseTitle: null,
    lessonTitle: null,
    ownerFullname: 'Owner',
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

  it('allows students to read but not write team pages', () => {
    const kbPage = makeKbPage({ ownerId: 'owner-1', visibility: 'team' });

    expect(
      resolveKbPageAccess({
        kbPage,
        organizationId: 'org-1',
        userId: 'student-1',
        roleId: ROLE.STUDENT
      })
    ).toEqual({ canRead: true, canWrite: false });
  });

  it('keeps team write access when a page is published', () => {
    const kbPage = makeKbPage({ ownerId: 'owner-1', visibility: 'public' });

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
});
