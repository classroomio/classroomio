import { describe, expect, it } from 'vitest';
import {
  canReadLinkedTemplate,
  canUseCourseTemplate,
  isAccountSharedCourseTemplate,
  isGlobalCourseTemplate
} from '@cio/db/queries/course/template-access';

const platformOrgId = '11111111-1111-4111-8111-111111111111';
const customerOrgId = '22222222-2222-4222-8222-222222222222';
const primaryOrgId = '33333333-3333-4333-8333-333333333333';
const siblingOrgId = '44444444-4444-4444-8444-444444444444';
const unrelatedOrgId = '55555555-5555-4555-8555-555555555555';

const globalTemplate = {
  isTemplate: true,
  publicForAll: true,
  status: 'ACTIVE',
  templateShareScope: 'ORGANIZATION' as const
};
const orgTemplate = {
  isTemplate: true,
  publicForAll: false,
  status: 'ACTIVE',
  templateShareScope: 'ORGANIZATION' as const
};
const accountTemplate = {
  isTemplate: true,
  publicForAll: false,
  status: 'ACTIVE',
  templateShareScope: 'ACCOUNT' as const
};

const sameAccount = { courseFamilyRootId: primaryOrgId, requesterFamilyRootId: primaryOrgId };
const otherAccount = { courseFamilyRootId: primaryOrgId, requesterFamilyRootId: unrelatedOrgId };

describe('canUseCourseTemplate', () => {
  it('allows an org to use its own template', () => {
    expect(canUseCourseTemplate(orgTemplate, customerOrgId, customerOrgId, platformOrgId)).toBe(true);
  });

  it('allows any org to use a platform template', () => {
    expect(canUseCourseTemplate(globalTemplate, platformOrgId, customerOrgId, platformOrgId)).toBe(true);
  });

  it('hides a public_for_all course that is not in the platform org', () => {
    expect(canUseCourseTemplate(globalTemplate, customerOrgId, platformOrgId, platformOrgId)).toBe(false);
    expect(isGlobalCourseTemplate(globalTemplate, customerOrgId, platformOrgId)).toBe(false);
  });

  it('hides global templates when the platform org is unset', () => {
    expect(canUseCourseTemplate(globalTemplate, platformOrgId, customerOrgId, undefined)).toBe(false);
  });

  it('rejects a course that is not a template', () => {
    expect(
      canUseCourseTemplate(
        { isTemplate: false, publicForAll: false, status: 'ACTIVE', templateShareScope: 'ACCOUNT' },
        customerOrgId,
        customerOrgId,
        platformOrgId
      )
    ).toBe(false);
  });
});

describe('account-shared templates', () => {
  it('lets a child use a template its primary shared', () => {
    expect(canUseCourseTemplate(accountTemplate, primaryOrgId, siblingOrgId, platformOrgId, sameAccount)).toBe(true);
  });

  it('lets the primary use a template a child shared', () => {
    expect(canUseCourseTemplate(accountTemplate, siblingOrgId, primaryOrgId, platformOrgId, sameAccount)).toBe(true);
  });

  it('hides an account-shared template from another account', () => {
    expect(canUseCourseTemplate(accountTemplate, primaryOrgId, unrelatedOrgId, platformOrgId, otherAccount)).toBe(
      false
    );
  });

  it('hides a same-account template that was never shared', () => {
    expect(canUseCourseTemplate(orgTemplate, primaryOrgId, siblingOrgId, platformOrgId, sameAccount)).toBe(false);
    expect(isAccountSharedCourseTemplate(orgTemplate, sameAccount)).toBe(false);
  });

  it('hides a shared template whose status is not ACTIVE', () => {
    expect(
      canUseCourseTemplate(
        { ...accountTemplate, status: 'DRAFT' },
        primaryOrgId,
        siblingOrgId,
        platformOrgId,
        sameAccount
      )
    ).toBe(false);
  });

  it('keeps a linked copy readable after the template is unshared', () => {
    const unshared = { isTemplate: true, publicForAll: false, templateShareScope: 'ORGANIZATION' as const };

    expect(canReadLinkedTemplate(unshared, primaryOrgId, siblingOrgId, platformOrgId, sameAccount)).toBe(true);
  });

  it('reads a linked copy from another account only while it is shared', () => {
    expect(canReadLinkedTemplate(accountTemplate, primaryOrgId, unrelatedOrgId, platformOrgId, otherAccount)).toBe(
      false
    );
  });
});
