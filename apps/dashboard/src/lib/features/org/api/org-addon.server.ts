import { classroomio, type InferResponseType } from '$lib/utils/services/api';
import { getApiKeyHeaders, safeServerApi } from '$lib/utils/services/api/server';

type SyncOrgAddonRequest = typeof classroomio.internal.addons.sync.$post;
type SyncOrgAddonSuccess = Extract<InferResponseType<SyncOrgAddonRequest>, { success: true }>;
export type SyncOrgAddonParams = Parameters<SyncOrgAddonRequest>[0]['json'];

/**
 * Server-side API methods for organization add-ons.
 * These methods use API key authentication and should only be used in server-side files (+server.ts).
 */
export class OrgAddonApiServer {
  /**
   * Mirrors a Polar add-on subscription into the organization's add-on grants.
   * @param params Subscription, product metadata and state taken from the Polar event
   * @returns Whether the add-on is active, the limit it grants and its quantity; null on error
   */
  static async sync(params: SyncOrgAddonParams) {
    const result = await safeServerApi<SyncOrgAddonSuccess>(() =>
      classroomio.internal.addons.sync.$post({ json: params }, getApiKeyHeaders())
    );

    if (!result.ok) {
      console.error('Error syncing org add-on (server):', result);
      return null;
    }

    return result.body.data;
  }
}
