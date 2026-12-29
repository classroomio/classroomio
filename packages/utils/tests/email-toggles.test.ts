import { describe, expect, it } from 'vitest';

import {
  isMandatoryEmail,
  memberEmailNotificationRowToApiResponse,
  ORG_EMAIL_NOTIFICATION_SECTIONS,
  PERSONAL_EMAIL_NOTIFICATION_SECTIONS,
  resolveEmailDelivery,
  TUTOR_ONLY_PERSONAL_EMAIL_NOTIFICATION_TOGGLE_KEYS
} from '../src/notifications';

const KB_COMMENT_EMAIL_IDS = ['kbPageCommentNew', 'kbPageCommentReply', 'kbPageCommentMention'];

describe('Knowledge Base comments email toggle', () => {
  it.each(KB_COMMENT_EMAIL_IDS)('makes %s optional and sends it by default', (emailId) => {
    expect(isMandatoryEmail(emailId)).toBe(false);
    expect(resolveEmailDelivery(emailId, undefined, undefined)).toBe(true);
    expect(resolveEmailDelivery(emailId, { newsfeed: false }, { session: false })).toBe(true);
  });

  it.each(KB_COMMENT_EMAIL_IDS)('stops %s when the member turns it off', (emailId) => {
    expect(resolveEmailDelivery(emailId, undefined, { kbComments: false })).toBe(false);
  });

  it.each(KB_COMMENT_EMAIL_IDS)('stops %s when the organization turns it off', (emailId) => {
    expect(resolveEmailDelivery(emailId, { kbComments: false }, { kbComments: true })).toBe(false);
  });

  it('shows the switch in a Knowledge Base section for team members and organization defaults', () => {
    const personal = PERSONAL_EMAIL_NOTIFICATION_SECTIONS.find((section) => section.id === 'knowledgeBase');
    const org = ORG_EMAIL_NOTIFICATION_SECTIONS.find((section) => section.id === 'knowledgeBase');

    expect(personal?.keys).toEqual(['kbComments']);
    expect(org?.keys).toEqual(['kbComments']);
    expect(TUTOR_ONLY_PERSONAL_EMAIL_NOTIFICATION_TOGGLE_KEYS).toContain('kbComments');
  });

  it('reports the switch as on for a member with no saved preferences', () => {
    expect(memberEmailNotificationRowToApiResponse(null).kbComments).toBe(true);
  });
});
