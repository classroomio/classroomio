import { ErrorCodes } from '@cio/utils/constants';
import type { NormalizedApiError } from '$lib/utils/services/api';

const COURSE_INVITE_ERROR_KEYS: Partial<Record<string, string>> = {
  [ErrorCodes.ORG_EMAIL_LINKED_TO_OTHER_ACCOUNT]: 'invite.course.messages.email_linked_elsewhere',
  [ErrorCodes.ORG_TEAM_INVITE_PENDING]: 'invite.course.messages.team_invite_pending',
  [ErrorCodes.ORG_MEMBER_ARCHIVED]: 'invite.course.messages.membership_inactive',
  [ErrorCodes.INVITE_RESTRICTED]: 'invite.course.messages.restricted',
  [ErrorCodes.UPGRADE_REQUIRED]: 'invite.course.messages.not_accepting'
};

/** Translation key explaining why a course invite could not be accepted; the generic retry copy when unknown. */
export function getCourseInviteErrorKey(error: NormalizedApiError): string {
  const knownKey = error.code ? COURSE_INVITE_ERROR_KEYS[error.code] : undefined;

  return knownKey ?? 'invite.course.messages.join_failed';
}
