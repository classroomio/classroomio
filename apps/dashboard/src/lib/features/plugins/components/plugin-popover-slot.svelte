<script lang="ts">
  import * as Popover from '@cio/ui/base/popover';
  import PluginHostFrame from './plugin-host-frame.svelte';
  import type { PluginActionEvent, PluginResourceContext, ResolvedContributionItem } from '../utils/types';

  interface Props {
    slot: ResolvedContributionItem;
    organizationId: string;
    target: string;
    resource?: PluginResourceContext;
    onAction?: (event: PluginActionEvent) => Promise<unknown> | unknown;
  }

  let { slot, organizationId, target, resource, onAction }: Props = $props();

  let popoverOpen = $state(false);
  let anchorEl = $state<HTMLElement | null>(null);
</script>

<div bind:this={anchorEl} class="shrink-0">
  <PluginHostFrame
    installationId={slot.installationId}
    pluginId={slot.pluginId}
    version={slot.version}
    contributionId={slot.contributionId}
    grantedScopes={slot.grantedScopes}
    availableEntrypoints={slot.availableEntrypoints}
    {organizationId}
    srcUrl={slot.artifactUrl}
    title={slot.title}
    className="block border-0"
    {target}
    {resource}
    {onAction}
    onPopoverOpen={() => (popoverOpen = true)}
    onPopoverClose={() => (popoverOpen = false)}
    onPopoverToggle={() => (popoverOpen = !popoverOpen)}
  />
</div>

<Popover.Root bind:open={popoverOpen}>
  <Popover.Content
    customAnchor={anchorEl}
    align="end"
    sideOffset={8}
    class="ui:p-0! ui:border-border ui:bg-background w-[340px] overflow-hidden rounded-xl border shadow-lg"
  >
    <PluginHostFrame
      installationId={slot.installationId}
      pluginId={slot.pluginId}
      version={slot.version}
      contributionId={slot.contributionId}
      grantedScopes={slot.grantedScopes}
      availableEntrypoints={slot.availableEntrypoints}
      {organizationId}
      srcUrl={slot.popoverArtifactUrl}
      title={slot.title}
      className="block w-full border-0"
      isPopoverContent={true}
      {target}
      {resource}
      {onAction}
      onPopoverClose={() => (popoverOpen = false)}
      onAfterNavigate={() => (popoverOpen = false)}
    />
  </Popover.Content>
</Popover.Root>
