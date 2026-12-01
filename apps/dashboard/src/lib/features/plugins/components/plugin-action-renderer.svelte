<script lang="ts">
  import { currentOrg } from '$lib/utils/store/org';
  import { Button } from '@cio/ui/base/button';
  import { pluginsApi } from '../api/plugins.svelte';
  import PluginHostFrame from './plugin-host-frame.svelte';
  import PluginIcon from './plugin-icon.svelte';
  import PluginOverlay from './plugin-overlay.svelte';
  import { resolvePluginActionUrl } from '../utils/plugin-actions';
  import type { PluginResourceContext, ResolvedContributionItem } from '../utils/types';
  import type { StableContributionTarget } from '@cio/utils/validation/plugin';

  interface Props {
    target: StableContributionTarget | string;
    context?: Record<string, string | number | boolean | null | undefined>;
    resource?: PluginResourceContext;
    className?: string;
    variant?: 'default' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'link';
    size?: 'default' | 'sm' | 'lg' | 'icon';
  }

  let { target, context = {}, resource, className = '', variant = 'outline', size = 'default' }: Props = $props();

  let listedKey = '';
  let contributions = $state<ResolvedContributionItem[]>([]);
  let activeOverlay = $state<{
    kind: 'modal' | 'drawer';
    action: ResolvedContributionItem;
  } | null>(null);

  const activeInstallationIds = $derived(
    pluginsApi.installations
      .filter((i) => i.status === 'active')
      .map((i) => i.id)
      .sort()
      .join(',')
  );

  $effect(() => {
    const orgId = $currentOrg.id;
    const key = `${orgId}:${target}:${activeInstallationIds}`;
    if (!orgId || key === listedKey) return;

    listedKey = key;
    void pluginsApi.listOrgContributions(orgId, target).then((result) => {
      if ($currentOrg.id === orgId && key === listedKey) contributions = result;
    });
  });

  const matchingActions = $derived.by(() => {
    return contributions.filter((contrib) => {
      const isMatch = contrib.target === target && contrib.renderMode === 'host';
      if (!isMatch) return false;
      const installation = pluginsApi.installations.find((inst) => inst.id === contrib.installationId);
      if (installation && installation.status !== 'active') return false;
      return true;
    });
  });

  function handleActionClick(action: (typeof matchingActions)[number]) {
    if (action.actionType === 'openUrl' && action.urlTemplate) {
      const resolvedUrl = resolvePluginActionUrl(action.urlTemplate, context, action.allowedDomains ?? []);
      if (!resolvedUrl) return;

      window.open(resolvedUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    if (action.actionType === 'openModal' && action.artifactUrl) {
      activeOverlay = { kind: 'modal', action };
      return;
    }

    if (action.actionType === 'openDrawer' && action.artifactUrl) {
      activeOverlay = { kind: 'drawer', action };
    }
  }
</script>

{#if matchingActions.length > 0}
  <div class="plugin-action-group flex flex-wrap items-center gap-2 {className}">
    {#each matchingActions as action (action.installationId + action.contributionId)}
      <Button {variant} {size} onclick={() => handleActionClick(action)} class="inline-flex items-center gap-2">
        <PluginIcon src={action.iconUrl} alt={action.label ?? action.id} />
        <span>{action.label}</span>
      </Button>
    {/each}
  </div>
{/if}

{#if activeOverlay?.action.artifactUrl}
  {@const overlayAction = activeOverlay.action}
  <PluginOverlay
    open={true}
    kind={activeOverlay.kind}
    title={overlayAction.modalTitle ?? overlayAction.label ?? overlayAction.id}
    modalSize={overlayAction.modalSize}
    drawerSide={overlayAction.drawerSide}
    onOpenChange={(open) => {
      if (!open) activeOverlay = null;
    }}
  >
    {#key `${activeOverlay.kind}:${overlayAction.installationId}:${overlayAction.contributionId}:${overlayAction.artifactUrl}`}
      <PluginHostFrame
        installationId={overlayAction.installationId}
        pluginId={overlayAction.pluginId}
        version={overlayAction.version}
        contributionId={overlayAction.contributionId}
        grantedScopes={overlayAction.grantedScopes}
        organizationId={$currentOrg.id}
        srcUrl={overlayAction.artifactUrl}
        title={overlayAction.modalTitle ?? overlayAction.label ?? overlayAction.id}
        {target}
        {resource}
        isOverlayContent={true}
        onCloseOverlay={() => {
          activeOverlay = null;
        }}
        className={activeOverlay.kind === 'drawer'
          ? 'block h-full w-full border-0'
          : 'block min-h-[240px] w-full border-0'}
      />
    {/key}
  </PluginOverlay>
{/if}
