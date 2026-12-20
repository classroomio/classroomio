import type { en } from '@/feature/assistant/translations/en';
import { SPACING } from '@/feature/common/constants/layout';
import type { OrgRole } from '@/feature/org/helpers/use-active-org';

type AssistantMessageKey = keyof typeof en;

type AssistantCopyKeys = {
  description: AssistantMessageKey;
  greeting: AssistantMessageKey;
  greetingNoName: AssistantMessageKey;
  prompts: readonly AssistantMessageKey[];
};

export const ASSISTANT_COPY_KEYS = {
  student: {
    description: 'description',
    greeting: 'greeting',
    greetingNoName: 'greetingNoName',
    prompts: ['promptNext', 'promptLiveClass', 'promptStreak', 'promptProgress']
  },
  tutor: {
    description: 'descriptionTutor',
    greeting: 'greetingTutor',
    greetingNoName: 'greetingTutorNoName',
    prompts: ['promptNudge', 'promptLowestCompletion', 'promptSubmissions', 'promptAnnouncement']
  },
  admin: {
    description: 'descriptionAdmin',
    greeting: 'greetingAdmin',
    greetingNoName: 'greetingAdminNoName',
    prompts: ['promptLearnersOverall', 'promptFastestGrowing', 'promptTeam', 'promptMonth']
  }
} as const satisfies Record<OrgRole, AssistantCopyKeys>;

export const ASSISTANT_CHAT_PATHS = {
  student: '/account/assistant/chat',
  tutor: '/account/staff-assistant/chat',
  admin: '/account/staff-assistant/chat'
} as const satisfies Record<OrgRole, string>;

/** Bottom padding a tab screen's scroll content needs so its last item clears the floating Ask AI button. */
export const ASSISTANT_CONTENT_INSET = SPACING.xxxl + 56;
