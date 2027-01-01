import { describe, expect, it } from 'vitest';
import { getSelfEnrollmentState, hasPrivateCourseInPath, resolvePathSettingsErrorMessage } from './path-settings';

describe('hasPrivateCourseInPath', () => {
  it('returns false when courses are empty or undefined', () => {
    expect(hasPrivateCourseInPath(undefined)).toBe(false);
    expect(hasPrivateCourseInPath(null)).toBe(false);
    expect(hasPrivateCourseInPath([])).toBe(false);
  });

  it('returns true when at least one course is private', () => {
    expect(hasPrivateCourseInPath([{ isPrivate: false }, { isPrivate: true }])).toBe(true);
    expect(hasPrivateCourseInPath([{ isPrivate: false }])).toBe(false);
  });
});

describe('getSelfEnrollmentState', () => {
  it('disables the switch and explains when the path is private', () => {
    expect(getSelfEnrollmentState({ isPrivate: true, hasPrivateCourse: false, selfEnrollment: false })).toEqual({
      disabled: true,
      blockedReasonKey: 'learningPath.settings.self_enrollment.private_blocked'
    });
  });

  it('disables the switch and explains when a private course is in the path and self-enrollment is off', () => {
    expect(getSelfEnrollmentState({ isPrivate: false, hasPrivateCourse: true, selfEnrollment: false })).toEqual({
      disabled: true,
      blockedReasonKey: 'learningPath.settings.self_enrollment.private_course_blocked'
    });
  });

  it('lets an admin turn off stale self-enrollment when a course in the path became private', () => {
    expect(getSelfEnrollmentState({ isPrivate: false, hasPrivateCourse: true, selfEnrollment: true })).toEqual({
      disabled: false,
      blockedReasonKey: 'learningPath.settings.self_enrollment.private_course_blocked'
    });
  });

  it('enables the switch with no blocked reason when path and courses are public', () => {
    expect(getSelfEnrollmentState({ isPrivate: false, hasPrivateCourse: false, selfEnrollment: true })).toEqual({
      disabled: false,
      blockedReasonKey: null
    });
  });
});

describe('resolvePathSettingsErrorMessage', () => {
  it('prefers slug, then selfEnrollment, then general, then other field errors, then fallbackError', () => {
    expect(
      resolvePathSettingsErrorMessage(
        { slug: 'learningPath.settings.general.slug_taken', selfEnrollment: 'Self-enrollment error' },
        'Fallback'
      )
    ).toBe('learningPath.settings.general.slug_taken');

    expect(
      resolvePathSettingsErrorMessage(
        { selfEnrollment: 'Self-enrollment cannot be enabled while the path includes private courses' },
        'Fallback'
      )
    ).toBe('Self-enrollment cannot be enabled while the path includes private courses');

    expect(resolvePathSettingsErrorMessage({ general: 'General error' }, 'Fallback')).toBe('General error');
    expect(resolvePathSettingsErrorMessage({ name: 'Name invalid' }, 'Fallback')).toBe('Name invalid');
    expect(resolvePathSettingsErrorMessage({}, 'Network error')).toBe('Network error');
    expect(resolvePathSettingsErrorMessage({}, null)).toBeUndefined();
    expect(resolvePathSettingsErrorMessage({}, '')).toBeUndefined();
  });
});
