import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import type {
  CatalogPluginDetails,
  CatalogPluginItem,
  GetCatalogPluginDetailsRequest,
  GetInstallationRequest,
  GetPluginUninstallImpactRequest,
  InstallationDetails,
  InstalledPluginItem,
  InstallPluginRequest,
  ListCatalogPluginsRequest,
  ListInstallationsRequest,
  ListContributionsRequest,
  ResolveQuestionPluginRequest,
  UpdateInstallationSettingsRequest,
  UpdateInstallationStatusRequest,
  UpdateOrgApprovalRequest,
  PluginInstallationStatus,
  PluginOrgApprovalStatus,
  UninstallPluginRequest,
  UpgradePluginRequest
} from '../utils/types';

export class PluginsApi extends BaseApiWithErrors {
  catalog = $state<CatalogPluginItem[]>([]);
  installations = $state<InstalledPluginItem[]>([]);
  selectedPlugin = $state<CatalogPluginDetails | null>(null);
  selectedInstallation = $state<InstallationDetails | null>(null);

  async listCatalog() {
    return this.execute<ListCatalogPluginsRequest>({
      requestFn: () => classroomio.plugins.catalog.$get(),
      logContext: 'fetching plugins catalog',
      onSuccess: (response) => {
        this.catalog = response.data;
      }
    });
  }

  async getCatalogDetails(pluginId: string) {
    return this.execute<GetCatalogPluginDetailsRequest>({
      requestFn: () => classroomio.plugins.catalog[':id'].$get({ param: { id: pluginId } }),
      logContext: 'fetching plugin details',
      onSuccess: (response) => {
        this.selectedPlugin = response.data;
      }
    });
  }

  async listOrgInstallations(orgId: string) {
    const response = await this.execute<ListInstallationsRequest>({
      requestFn: () =>
        classroomio.plugins.installations.$get(undefined, {
          headers: { 'cio-org-id': orgId }
        }),
      logContext: 'fetching organization installations',
      onSuccess: (response) => {
        this.installations = response.data;
      }
    });

    return response?.data ?? [];
  }

  async listOrgContributions(orgId: string, target?: string, pageMode?: 'view' | 'edit') {
    const query: { target?: string; pageMode?: 'view' | 'edit' } = {};
    if (target) query.target = target;
    if (pageMode) query.pageMode = pageMode;

    const response = await this.execute<ListContributionsRequest>({
      requestFn: () =>
        classroomio.plugins.installations.contributions.$get(
          { query: Object.keys(query).length > 0 ? query : undefined },
          {
            headers: { 'cio-org-id': orgId }
          }
        ),
      logContext: 'fetching organization plugin contributions'
    });

    return response?.data ?? [];
  }

  async resolveQuestionPlugin(
    orgId: string,
    params: {
      pluginId: string;
      installationId: string;
      pluginVersion: string;
      artifactDigest: string;
      contributionId: string;
      mode?: 'edit' | 'take' | 'preview' | 'review' | 'submission';
    }
  ) {
    const response = await this.execute<ResolveQuestionPluginRequest>({
      requestFn: () =>
        classroomio.plugins.installations['resolve-question'].$post(
          {
            json: {
              pluginId: params.pluginId,
              installationId: params.installationId,
              pluginVersion: params.pluginVersion,
              artifactDigest: params.artifactDigest,
              contributionId: params.contributionId,
              mode: params.mode ?? 'take'
            }
          },
          { headers: { 'cio-org-id': orgId } }
        ),
      logContext: 'resolving question plugin'
    });

    return response?.data ?? null;
  }

  async install(pluginId: string, version: string, orgId: string, settings?: Record<string, unknown>) {
    return this.execute<InstallPluginRequest>({
      requestFn: () =>
        classroomio.plugins.installations[':id']['install'].$post(
          {
            param: { id: pluginId },
            json: {
              pluginId,
              version,
              ownerType: 'organization',
              organizationId: orgId,
              settings: settings ?? {}
            }
          },
          {
            headers: { 'cio-org-id': orgId }
          }
        ),
      logContext: 'installing plugin',
      onSuccess: () => {
        void this.listOrgInstallations(orgId);
      }
    });
  }

  async getInstallation(installationId: string, orgId: string) {
    return this.execute<GetInstallationRequest>({
      requestFn: () =>
        classroomio.plugins.installations[':installationId'].$get(
          { param: { installationId } },
          { headers: { 'cio-org-id': orgId } }
        ),
      logContext: 'fetching installation details',
      onSuccess: (response) => {
        this.selectedInstallation = response.data;
      }
    });
  }

  async updateStatus(installationId: string, status: PluginInstallationStatus, orgId: string) {
    return this.execute<UpdateInstallationStatusRequest>({
      requestFn: () =>
        classroomio.plugins.installations[':installationId']['status'].$patch(
          {
            param: { installationId },
            json: { status }
          },
          {
            headers: { 'cio-org-id': orgId }
          }
        ),
      logContext: 'updating plugin installation status',
      onSuccess: () => {
        void this.listOrgInstallations(orgId);
      }
    });
  }

  async getUninstallImpact(installationId: string, orgId: string) {
    const response = await this.execute<GetPluginUninstallImpactRequest>({
      requestFn: () =>
        classroomio.plugins.installations[':installationId']['uninstall-impact'].$get(
          { param: { installationId } },
          { headers: { 'cio-org-id': orgId } }
        ),
      logContext: 'calculating plugin uninstall impact'
    });

    return response?.data ?? null;
  }

  async uninstall(
    installationId: string,
    orgId: string,
    options: { deletePluginStorage: boolean; removePublishedOutputs: boolean }
  ) {
    return this.execute<UninstallPluginRequest>({
      requestFn: () =>
        classroomio.plugins.installations[':installationId'].uninstall.$post(
          { param: { installationId }, json: options },
          { headers: { 'cio-org-id': orgId } }
        ),
      logContext: 'uninstalling plugin',
      onSuccess: () => {
        void this.listOrgInstallations(orgId);
      }
    });
  }

  async updateSettings(installationId: string, settings: Record<string, unknown>, orgId: string) {
    return this.execute<UpdateInstallationSettingsRequest>({
      requestFn: () =>
        classroomio.plugins.installations[':installationId']['settings'].$patch(
          {
            param: { installationId },
            json: { settings }
          },
          {
            headers: { 'cio-org-id': orgId }
          }
        ),
      logContext: 'updating plugin installation settings'
    });
  }

  async upgrade(installationId: string, version: string, orgId: string, approvedScopes?: string[]) {
    return this.execute<UpgradePluginRequest>({
      requestFn: () =>
        classroomio.plugins.installations[':installationId'].upgrade.$post(
          {
            param: { installationId },
            json: {
              version,
              ...(approvedScopes ? { approvedScopes } : {})
            }
          },
          {
            headers: { 'cio-org-id': orgId }
          }
        ),
      logContext: 'upgrading plugin installation',
      onSuccess: () => {
        void this.listOrgInstallations(orgId);
      }
    });
  }

  async updateApproval(installationId: string, approval: PluginOrgApprovalStatus, orgId: string) {
    return this.execute<UpdateOrgApprovalRequest>({
      requestFn: () =>
        classroomio.plugins.installations[':installationId']['approval'].$patch(
          {
            param: { installationId },
            json: { approval }
          },
          {
            headers: { 'cio-org-id': orgId }
          }
        ),
      logContext: 'updating plugin organization approval',
      onSuccess: () => {
        void this.listOrgInstallations(orgId);
      }
    });
  }
}

export const pluginsApi = new PluginsApi();
