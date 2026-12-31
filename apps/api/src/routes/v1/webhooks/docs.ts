export const WEBHOOK_SUBSCRIPTIONS_TAG = 'Webhook Subscriptions';

export const CONNECTED_APP_RULE =
  'only OAuth-connected apps can call it, and their connecting admin must still be an org admin';

const webhookForbiddenBase = (scope: 'webhook:subscription:read' | 'webhook:subscription:write') =>
  `${scope}; OAuth admin only. Codes: OAUTH_CONNECTION_REQUIRED, UPGRADE_REQUIRED, ORG_TEAM_NOT_AUTHORIZED`;

export const webhookSubscriptionForbidden = (scope: 'webhook:subscription:read' | 'webhook:subscription:write') => ({
  description: webhookForbiddenBase(scope)
});

export const WEBHOOK_DELIVERIES_TAG = 'Webhook Deliveries';

export const WEBHOOK_DELIVERY_LOG_RULE = 'the key creator must be an org admin';

export const webhookDeliveryForbidden = (scope: 'organization:read' | 'organization:write') => ({
  description: `${scope}; Codes: ORG_TEAM_NOT_AUTHORIZED (key creator is not an org admin), UPGRADE_REQUIRED (plan does not allow webhooks)`
});
