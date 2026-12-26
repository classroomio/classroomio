import { describe, expect, it } from 'vitest';

import { getImportOutcomeLabelKey, hasAcceptedImportRow } from './invite-utils';

describe('hasAcceptedImportRow', () => {
  it('is true when at least one person was added or re-invited', () => {
    expect(hasAcceptedImportRow([{ status: 'over_seat_limit' }, { status: 'ready' }])).toBe(true);
    expect(hasAcceptedImportRow([{ status: 'already_member' }])).toBe(true);
    expect(hasAcceptedImportRow([{ status: 'invite_resent' }])).toBe(true);
    expect(hasAcceptedImportRow([{ status: 'already_invited' }])).toBe(true);
  });

  it('is false when every row was rejected at the learner limit or otherwise', () => {
    expect(hasAcceptedImportRow([{ status: 'over_seat_limit' }, { status: 'over_seat_limit' }])).toBe(false);
    expect(hasAcceptedImportRow([{ status: 'is_staff' }, { status: 'archived' }])).toBe(false);
    expect(hasAcceptedImportRow([])).toBe(false);
  });
});

describe('getImportOutcomeLabelKey', () => {
  it('labels a row rejected at the learner limit', () => {
    expect(getImportOutcomeLabelKey({ status: 'over_seat_limit' })).toBe('audience.import.status.over_seat_limit');
  });

  it('labels an existing member by their course or cohort enrollment outcome', () => {
    expect(getImportOutcomeLabelKey({ status: 'already_member', enrollment: 'enrolled' })).toBe(
      'course.navItem.people.invite_modal.outcomes.enrolled'
    );
    expect(getImportOutcomeLabelKey({ status: 'already_member', enrollment: 'already_enrolled' })).toBe(
      'course.navItem.people.invite_modal.outcomes.already_enrolled'
    );
  });

  it('labels an existing member without an enrollment outcome as added, not as already enrolled', () => {
    expect(getImportOutcomeLabelKey({ status: 'already_member' })).toBe(
      'course.navItem.people.invite_modal.outcomes.added'
    );
  });
});
