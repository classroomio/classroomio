import { BellIcon } from 'phosphor-react-native/src/icons/Bell';
import { BookOpenIcon } from 'phosphor-react-native/src/icons/BookOpen';
import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { ChatCircleIcon } from 'phosphor-react-native/src/icons/ChatCircle';
import { ClipboardTextIcon } from 'phosphor-react-native/src/icons/ClipboardText';
import { ClockIcon } from 'phosphor-react-native/src/icons/Clock';
import { CreditCardIcon } from 'phosphor-react-native/src/icons/CreditCard';
import { FlameIcon } from 'phosphor-react-native/src/icons/Flame';
import { GaugeIcon } from 'phosphor-react-native/src/icons/Gauge';
import { HandWavingIcon } from 'phosphor-react-native/src/icons/HandWaving';
import { ListChecksIcon } from 'phosphor-react-native/src/icons/ListChecks';
import { MedalIcon } from 'phosphor-react-native/src/icons/Medal';
import { MegaphoneIcon } from 'phosphor-react-native/src/icons/Megaphone';
import { PlugsConnectedIcon } from 'phosphor-react-native/src/icons/PlugsConnected';
import { StudentIcon } from 'phosphor-react-native/src/icons/Student';
import { TargetIcon } from 'phosphor-react-native/src/icons/Target';
import { TrayIcon } from 'phosphor-react-native/src/icons/Tray';
import { UserPlusIcon } from 'phosphor-react-native/src/icons/UserPlus';
import { UsersThreeIcon } from 'phosphor-react-native/src/icons/UsersThree';
import { WarningIcon } from 'phosphor-react-native/src/icons/Warning';
import type { TNotificationCategory } from '@cio/utils/constants/notifications';

import type { AppIcon } from '@/feature/common/components/icon';
import type { IconTileTone } from '@/feature/common/components/icon-tile';

import type { en } from '@/feature/notifications/translations/en';

type NotificationsKey = keyof typeof en;

export type NotificationCategoryDisplay = {
  label: NotificationsKey;
  icon: AppIcon;
  /** Tinted only where the category signals urgency; everything else stays neutral. */
  tone: IconTileTone;
};

/** Icon, tile tone and `notificationsCatalog` keys for each preference category. */
export const NOTIFICATION_CATEGORY_DISPLAY = {
  course_assigned: {
    label: 'categoryCourseAssigned',
    icon: BookOpenIcon,
    tone: 'neutral'
  },
  deadline_reminder: {
    label: 'categoryDeadlineReminder',
    icon: ClockIcon,
    tone: 'warning'
  },
  overdue: { label: 'categoryOverdue', icon: WarningIcon, tone: 'danger' },
  renewal_due: {
    label: 'categoryRenewalDue',
    icon: ClockIcon,
    tone: 'warning'
  },
  new_content: {
    label: 'categoryNewContent',
    icon: MegaphoneIcon,
    tone: 'neutral'
  },
  exercise_graded: {
    label: 'categoryExerciseGraded',
    icon: ClipboardTextIcon,
    tone: 'neutral'
  },
  community_reply: {
    label: 'categoryCommunityReply',
    icon: ChatCircleIcon,
    tone: 'neutral'
  },
  certificate_issued: {
    label: 'categoryCertificateIssued',
    icon: MedalIcon,
    tone: 'neutral'
  },
  cohort_goal: {
    label: 'categoryCohortGoal',
    icon: TargetIcon,
    tone: 'neutral'
  },
  live_session: {
    label: 'categoryLiveSession',
    icon: CalendarBlankIcon,
    tone: 'neutral'
  },
  new_assignment: {
    label: 'categoryNewAssignment',
    icon: ClipboardTextIcon,
    tone: 'neutral'
  },
  recommendation: {
    label: 'categoryRecommendation',
    icon: MedalIcon,
    tone: 'neutral'
  },
  goals: {
    label: 'categoryGoals',
    icon: FlameIcon,
    tone: 'neutral'
  },
  tutor_reminder: {
    label: 'categoryTutorReminder',
    icon: HandWavingIcon,
    tone: 'neutral'
  },
  grading: {
    label: 'categoryGrading',
    icon: TrayIcon,
    tone: 'neutral'
  },
  new_student: {
    label: 'categoryNewStudent',
    icon: UserPlusIcon,
    tone: 'neutral'
  },
  learner_attention: {
    label: 'categoryLearnerAttention',
    icon: StudentIcon,
    tone: 'neutral'
  },
  attendance: {
    label: 'categoryAttendance',
    icon: ListChecksIcon,
    tone: 'neutral'
  },
  course_team: {
    label: 'categoryCourseTeam',
    icon: UsersThreeIcon,
    tone: 'neutral'
  },
  plan_limits: {
    label: 'categoryPlanLimits',
    icon: GaugeIcon,
    tone: 'neutral'
  },
  billing: {
    label: 'categoryBilling',
    icon: CreditCardIcon,
    tone: 'neutral'
  },
  integrations: {
    label: 'categoryIntegrations',
    icon: PlugsConnectedIcon,
    tone: 'neutral'
  }
} as const satisfies Record<TNotificationCategory, NotificationCategoryDisplay>;

/** Shown for a category this app version does not know, which a newer server can send. */
export const FALLBACK_CATEGORY_DISPLAY = {
  label: 'title',
  icon: BellIcon,
  tone: 'neutral'
} as const satisfies NotificationCategoryDisplay;

/** Display order of the preference switches. */
export const NOTIFICATION_PREFERENCE_ORDER: TNotificationCategory[] = [
  'new_assignment',
  'grading',
  'live_session',
  'exercise_graded',
  'new_student',
  'course_team',
  'course_assigned',
  'deadline_reminder',
  'overdue',
  'renewal_due',
  'certificate_issued',
  'goals',
  'new_content',
  'tutor_reminder',
  'recommendation',
  'community_reply',
  'learner_attention',
  'attendance',
  'plan_limits',
  'billing',
  'integrations'
];

/** Categories a tutor or admin manages in the app; students see every category the server returns. */
export const STAFF_NOTIFICATION_CATEGORIES: Record<'tutor' | 'admin', TNotificationCategory[]> = {
  tutor: ['grading', 'new_student', 'learner_attention', 'attendance', 'course_team', 'live_session'],
  admin: ['plan_limits', 'billing', 'integrations']
};

export const NOTIFICATIONS_PAGE_SIZE = 20;

/** Sessions after which the push pre-prompt may appear, so it never interrupts a first launch. */
export const PUSH_PROMPT_MIN_SESSIONS = 2;

export const PUSH_PROMPT_DELAY_MS = 4000;

export const PUSH_PROMPT_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

export const ANDROID_NOTIFICATION_CHANNEL_ID = 'default';
