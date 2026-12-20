import { classroomio, type InferResponseType } from '$lib/utils/services/api';

export type ListAccountOrganizationsRequest = typeof classroomio.account.organizations.$get;
export type CreateAccountOrganizationRequest = typeof classroomio.account.organizations.$post;
export type DeleteAccountOrganizationRequest = (typeof classroomio.account.organizations)[':organizationId']['$delete'];
export type GetAccountUsageRequest = typeof classroomio.account.usage.$get;
export type LoginLinkTokenRequest = (typeof classroomio.account)['login-link-token']['$post'];

type ListSuccess = Extract<InferResponseType<ListAccountOrganizationsRequest>, { success: true }>;
type UsageSuccess = Extract<InferResponseType<GetAccountUsageRequest>, { success: true }>;

export type AccountOrganizationList = ListSuccess['data']['organizations'];
export type AccountOrganizationLimits = ListSuccess['data']['limits'];
export type AccountOrganization = AccountOrganizationList[number];
export type AccountUsage = UsageSuccess['data'];
