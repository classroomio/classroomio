import { classroomio, type InferResponseType } from '$lib/utils/services/api';

export type UpdateProfileRequest = typeof classroomio.account.profile.$put;
export type UpdateProfileSuccess = Extract<InferResponseType<UpdateProfileRequest>, { success: true }>;
export type UpdateProfileResponseProfile = UpdateProfileSuccess['profile'];

export type GetUsageRequest = typeof classroomio.agent.usage.$get;
export type GetPurchasedRequest = (typeof classroomio.agent.usage)['purchased']['$get'];
export type GetLeaderboardRequest = (typeof classroomio.agent.usage)['leaderboard']['$get'];

type GetUsageSuccess = Extract<InferResponseType<GetUsageRequest>, { success: true }>;
type GetPurchasedSuccess = Extract<InferResponseType<GetPurchasedRequest>, { success: true }>;
type GetLeaderboardSuccess = Extract<InferResponseType<GetLeaderboardRequest>, { success: true }>;

export type AiUsageData = GetUsageSuccess['data'];
export type PurchasedSummaryData = GetPurchasedSuccess['data'];
export type LeaderboardData = GetLeaderboardSuccess['data'];
export type LeaderboardEntry = LeaderboardData['entries'][number];

export type GetMemberEmailNotificationsRequest =
  (typeof classroomio.organization.member)['email-notifications']['$get'];
export type UpdateMemberEmailNotificationsRequest =
  (typeof classroomio.organization.member)['email-notifications']['$put'];

export type GetMemberEmailNotificationsSuccess = Extract<
  InferResponseType<GetMemberEmailNotificationsRequest>,
  { success: true }
>;
export type MemberEmailNotificationPreferences = GetMemberEmailNotificationsSuccess['data'];

export type BillingPortalAccess =
  | { status: 'allowed'; customerId: string }
  | { status: 'forbidden' }
  | { status: 'no-customer' };

export type PlanChangeAccess =
  | { status: 'allowed'; subscriptionId: string; planName: string | null }
  | { status: 'forbidden' }
  | { status: 'no-subscription' };

export type SubscribeAccess =
  | { status: 'allowed'; orgId: string; orgSlug: string; memberId: number }
  | { status: 'forbidden' }
  | { status: 'not-eligible' }
  | { status: 'has-subscription' };

export type AddonCheckoutKey = 'extra-organization' | 'extra-storage';

export type AddonCheckoutAccess =
  | { status: 'allowed'; orgId: string; orgSlug: string; memberId: number }
  | { status: 'forbidden' }
  | { status: 'not-eligible' };

export type TranscriptionCheckoutAccess =
  | { status: 'allowed'; orgId: string; orgSlug: string }
  | { status: 'forbidden' }
  | { status: 'not-eligible' };

export type TeamMemberStatusTab = 'all' | 'active' | 'pending';
export type TeamMemberRoleFilter = 'all' | 'admin' | 'tutor';

export interface FeaturedPathItem {
  id: string;
  name: string;
  coverImage: string;
}

/** Featured learning paths picked in the landing page editor and not saved yet. */
export interface FeaturedPathsDraft {
  siteName: string;
  paths: FeaturedPathItem[];
}

export type GetTranscriptionRequest = typeof classroomio.organization.transcription.$get;
export type UpdateTranscriptionRequest = typeof classroomio.organization.transcription.$put;
export type GetTranscriptionHistoryRequest = (typeof classroomio.organization.transcription)['history']['$get'];

export type GetTranscriptionSuccess = Extract<InferResponseType<GetTranscriptionRequest>, { success: true }>;
type GetTranscriptionHistorySuccess = Extract<InferResponseType<GetTranscriptionHistoryRequest>, { success: true }>;

export type TranscriptionSummaryData = GetTranscriptionSuccess['data'];
export type TranscriptionHistoryData = GetTranscriptionHistorySuccess['data'];
export type TranscriptionUsageEntry = TranscriptionHistoryData['usage'][number];
export type TranscriptionPurchaseEntry = TranscriptionHistoryData['purchases'][number];
