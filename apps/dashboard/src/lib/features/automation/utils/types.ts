import type { TZapierAppCategory, TZapierRecipeStep } from '@cio/utils/constants/zapier';
import { classroomio, type InferRequestType, type InferResponseType } from '$lib/utils/services/api';

export type ListAutomationKeysRequest = (typeof classroomio.organization)['automation']['keys']['$get'];
export type GetAutomationUsageRequest = (typeof classroomio.organization)['automation']['usage']['$get'];
export type CreateAutomationKeyRequest = (typeof classroomio.organization)['automation']['keys']['$post'];
export type RevokeAutomationKeyRequest = (typeof classroomio.organization)['automation']['keys'][':keyId']['$delete'];
export type RotateAutomationKeyRequest =
  (typeof classroomio.organization)['automation']['keys'][':keyId']['rotate']['$post'];

export type ListConnectedAppsRequest = (typeof classroomio.organization)['automation']['connected-apps']['$get'];
export type RevokeConnectedAppRequest =
  (typeof classroomio.organization)['automation']['connected-apps'][':consentId']['$delete'];
export type GetOAuthConfigRequest = typeof classroomio.oauth.config.$get;

export type ListAutomationKeysSuccess = Extract<InferResponseType<ListAutomationKeysRequest>, { success: true }>;
export type GetAutomationUsageSuccess = Extract<InferResponseType<GetAutomationUsageRequest>, { success: true }>;
export type CreateAutomationKeySuccess = Extract<InferResponseType<CreateAutomationKeyRequest>, { success: true }>;
export type RevokeAutomationKeySuccess = Extract<InferResponseType<RevokeAutomationKeyRequest>, { success: true }>;
export type RotateAutomationKeySuccess = Extract<InferResponseType<RotateAutomationKeyRequest>, { success: true }>;

export type ListConnectedAppsSuccess = Extract<InferResponseType<ListConnectedAppsRequest>, { success: true }>;
export type GetOAuthConfigSuccess = Extract<InferResponseType<GetOAuthConfigRequest>, { success: true }>;

export type ConnectedApp = ListConnectedAppsSuccess['data'][number];
export type AutomationKey = ListAutomationKeysSuccess['data'][number];
export type AutomationKeyType = AutomationKey['type'];
export type CreatableAutomationKeyType = InferRequestType<CreateAutomationKeyRequest>['json']['type'];
export type AutomationUsage = GetAutomationUsageSuccess['data'];
export type AutomationKeyScope = NonNullable<InferRequestType<CreateAutomationKeyRequest>['json']['scopes']>[number];
export type ApiKeyScopeSelection = { fullAccess: boolean; dataRead: boolean; dataPii: boolean };
export type ApiKeyAccessBadge = 'full_access' | 'data' | 'data_pii';

export type ListWebhooksRequest = (typeof classroomio.organization)['webhooks']['$get'];
export type CreateWebhookRequest = (typeof classroomio.organization)['webhooks']['$post'];
export type UpdateWebhookRequest = (typeof classroomio.organization)['webhooks'][':webhookId']['$put'];
export type DeleteWebhookRequest = (typeof classroomio.organization)['webhooks'][':webhookId']['$delete'];
export type RegenerateWebhookSecretRequest =
  (typeof classroomio.organization)['webhooks'][':webhookId']['secret']['$post'];
export type SendTestWebhookRequest = (typeof classroomio.organization)['webhooks'][':webhookId']['test']['$post'];
export type ListWebhookDeliveriesRequest =
  (typeof classroomio.organization)['webhooks'][':webhookId']['deliveries']['$get'];
export type GetWebhookDeliveryRequest =
  (typeof classroomio.organization)['webhooks'][':webhookId']['deliveries'][':deliveryId']['$get'];
export type RedeliverWebhookRequest =
  (typeof classroomio.organization)['webhooks'][':webhookId']['deliveries'][':deliveryId']['redeliver']['$post'];

export type ListWebhooksSuccess = Extract<InferResponseType<ListWebhooksRequest>, { success: true }>;
export type CreateWebhookSuccess = Extract<InferResponseType<CreateWebhookRequest>, { success: true }>;
export type ListWebhookDeliveriesSuccess = Extract<InferResponseType<ListWebhookDeliveriesRequest>, { success: true }>;
export type GetWebhookDeliverySuccess = Extract<InferResponseType<GetWebhookDeliveryRequest>, { success: true }>;

export type Webhook = ListWebhooksSuccess['data'][number];
export type WebhookHealth = Webhook['health'];
export type WebhookEventMode = Webhook['eventMode'];
export type WebhookDeliverySummary = ListWebhookDeliveriesSuccess['data'][number];
export type WebhookDeliveryStatus = WebhookDeliverySummary['status'];
export type WebhookDeliveryPagination = ListWebhookDeliveriesSuccess['pagination'];
export type WebhookDeliveryDetail = GetWebhookDeliverySuccess['data'];

export type WebhookFormFields = {
  name: string;
  payloadUrl: string;
  secret: string;
  verifySsl: boolean;
  eventMode: WebhookEventMode;
  eventTypes: string[];
  isActive: boolean;
};

export type GetZapierOverviewRequest = (typeof classroomio.organization)['automation']['zapier']['$get'];
export type RedeliverZapierTriggersRequest =
  (typeof classroomio.organization)['automation']['zapier']['triggers']['redeliver']['$post'];
export type GetZapierOverviewSuccess = Extract<InferResponseType<GetZapierOverviewRequest>, { success: true }>;
export type ZapierOverview = GetZapierOverviewSuccess['data'];
export type RedeliverZapierTriggersSuccess = Extract<
  InferResponseType<RedeliverZapierTriggersRequest>,
  { success: true }
>;
export type RedeliverZapierTriggersResult = RedeliverZapierTriggersSuccess['data'];
export type ZapierConnection = ZapierOverview['connections'][number];
export type ZapierTrigger = ZapierConnection['triggers'][number];

export type ZapierAppCategory = TZapierAppCategory;
export type ZapierDirectoryCategory = ZapierAppCategory | 'all';

export type ZapierDirectoryState = {
  query: string;
  category: ZapierDirectoryCategory;
};

export type ZapierDirectoryCounts = {
  all: number;
  categories: Record<ZapierAppCategory, number>;
};

export type ZapierZapStep = TZapierRecipeStep;

export type ZapierAccess = 'read_write' | 'read_only';
