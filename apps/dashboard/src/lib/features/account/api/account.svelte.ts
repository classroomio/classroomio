import type {
  AccountUsage,
  AccountWorkspaceLimits,
  AccountWorkspaceList,
  CreateAccountWorkspaceRequest,
  DeleteAccountWorkspaceRequest,
  GetAccountUsageRequest,
  ListAccountWorkspacesRequest,
  LoginLinkTokenRequest
} from '../utils/types';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { currentOrg } from '$lib/utils/store/org';
import { get } from 'svelte/store';
import { ZCreateWorkspace, type TCreateWorkspace } from '@cio/utils/validation/account';

import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { snackbar } from '$features/ui/snackbar/store';
import { showLimitReachedPromptForError } from '$features/ui/utils/limit-reached-utils';

class AccountApi extends BaseApiWithErrors {
  workspaces = $state<AccountWorkspaceList>([]);
  limits = $state<AccountWorkspaceLimits | null>(null);
  limitsOrgId = $state<string | null>(null);
  usage = $state<AccountUsage | null>(null);

  async listWorkspaces() {
    const requestedOrgId = get(currentOrg).id;

    return this.execute<ListAccountWorkspacesRequest>({
      requestFn: () => classroomio.account.workspaces.$get(),
      logContext: 'fetching account workspaces',
      onSuccess: (response) => {
        this.workspaces = response.data.workspaces;
        this.limits = response.data.limits;
        this.limitsOrgId = requestedOrgId;
      }
    });
  }

  /** Workspace limits loaded while `orgId` was the active org, or null when none were loaded for it. */
  limitsFor(orgId: string): AccountWorkspaceLimits | null {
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

  async createWorkspace(fields: TCreateWorkspace) {
    const parsed = ZCreateWorkspace.safeParse(fields);
    if (!parsed.success) {
      this.errors = mapZodErrorsToTranslations(parsed.error);
      return;
    }

    return this.execute<CreateAccountWorkspaceRequest>({
      requestFn: () => classroomio.account.workspaces.$post({ json: parsed.data }),
      logContext: 'creating workspace',
      onSuccess: async (response) => {
        this.workspaces = [...this.workspaces, response.data];
        snackbar.success('snackbar.account.workspaceCreated');
        await this.listWorkspaces();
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

  async deleteWorkspace(workspaceId: string) {
    return this.execute<DeleteAccountWorkspaceRequest>({
      requestFn: () => classroomio.account.workspaces[':workspaceId'].$delete({ param: { workspaceId } }),
      logContext: 'deleting workspace',
      onSuccess: () => {
        this.workspaces = this.workspaces.filter((row) => row.id !== workspaceId);
        snackbar.success('snackbar.account.workspaceDeleted');
        void this.listWorkspaces();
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
