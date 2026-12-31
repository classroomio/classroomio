import type {
  AccountUsage,
  AccountOrganizationLimits,
  AccountOrganizationList,
  CreateAccountOrganizationRequest,
  DeleteAccountOrganizationRequest,
  GetAccountUsageRequest,
  ListAccountOrganizationsRequest,
  LoginLinkTokenRequest
} from '../utils/types';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { currentOrg } from '$lib/utils/store/org';
import { get } from 'svelte/store';
import { ZCreateAccountOrganization, type TCreateAccountOrganization } from '@cio/utils/validation/account';

import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { snackbar } from '$features/ui/snackbar/store';
import { showLimitReachedPromptForError } from '$features/ui/utils/limit-reached-utils';

class AccountApi extends BaseApiWithErrors {
  organizations = $state<AccountOrganizationList>([]);
  limits = $state<AccountOrganizationLimits | null>(null);
  limitsOrgId = $state<string | null>(null);
  usage = $state<AccountUsage | null>(null);

  async listOrganizations() {
    const requestedOrgId = get(currentOrg).id;

    return this.execute<ListAccountOrganizationsRequest>({
      requestFn: () => classroomio.account.organizations.$get(),
      logContext: 'fetching account organizations',
      onSuccess: (response) => {
        this.organizations = response.data.organizations;
        this.limits = response.data.limits;
        this.limitsOrgId = requestedOrgId;
      }
    });
  }

  /** Organization limits loaded while `orgId` was the active org, or null when none were loaded for it. */
  limitsFor(orgId: string): AccountOrganizationLimits | null {
    return this.limitsOrgId === orgId ? this.limits : null;
  }

  /**
   * Mints a short-lived login-link token that signs the current user in on another host.
   * Returns undefined on failure.
   */
  async createLoginLinkToken(): Promise<string | undefined> {
    const result = await this.execute<LoginLinkTokenRequest>({
      requestFn: () => classroomio.account['login-link-token'].$post(),
      logContext: 'creating login link token'
    });

    return result?.data.token;
  }

  async loadUsage() {
    return this.execute<GetAccountUsageRequest>({
      requestFn: () => classroomio.account.usage.$get(),
      logContext: 'fetching account usage',
      onSuccess: (response) => {
        this.usage = response.data;
      }
    });
  }

  async createOrganization(fields: TCreateAccountOrganization) {
    const parsed = ZCreateAccountOrganization.safeParse(fields);
    if (!parsed.success) {
      this.errors = mapZodErrorsToTranslations(parsed.error);
      return;
    }

    return this.execute<CreateAccountOrganizationRequest>({
      requestFn: () => classroomio.account.organizations.$post({ json: parsed.data }),
      logContext: 'creating organization',
      onSuccess: async (response) => {
        this.organizations = [...this.organizations, response.data];
        snackbar.success('snackbar.account.organizationCreated');
        await this.listOrganizations();
      },
      onError: (result) => {
        if (showLimitReachedPromptForError(result)) return;

        if (result.code) {
          snackbar.error(`snackbar.account.${result.code.toLowerCase()}`);
        } else {
          snackbar.error(result.message);
        }
      }
    });
  }

  async deleteOrganization(organizationId: string) {
    return this.execute<DeleteAccountOrganizationRequest>({
      requestFn: () => classroomio.account.organizations[':organizationId'].$delete({ param: { organizationId } }),
      logContext: 'deleting organization',
      onSuccess: () => {
        this.organizations = this.organizations.filter((row) => row.id !== organizationId);
        snackbar.success('snackbar.account.organizationDeleted');
        void this.listOrganizations();
      },
      onError: (result) => {
        if (result.code) {
          snackbar.error(`snackbar.account.${result.code.toLowerCase()}`);
        } else {
          snackbar.error(result.message);
        }
      }
    });
  }
}

export const accountApi = new AccountApi();
