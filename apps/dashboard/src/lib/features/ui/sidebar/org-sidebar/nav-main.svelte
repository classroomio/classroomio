<script lang="ts">
  import {
    currentOrgPath,
    currentOrg,
    isOrgAdmin,
    isFreePlan,
    isStudentLimitReached,
    isStorageLimitReached
  } from '$lib/utils/store/org';
  import * as Collapsible from '@cio/ui/base/collapsible';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { t } from '$lib/utils/functions/translations';
  import { page } from '$app/state';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
  import { getOrgNavigationGroups } from '$features/ui/navigation/org-navigation';
  import { HoverableItem, ZapIcon } from '@cio/ui/custom/moving-icons';
  import { formatCompactCount } from '@cio/utils/functions';
  import { orgNavCountsApi } from './org-nav-counts.svelte';

  const groups = $derived(
    getOrgNavigationGroups(
      $currentOrgPath,
      $currentOrg,
      $isOrgAdmin,
      $t,
      page.url.pathname + page.url.search,
      {
        students: $isStudentLimitReached,
        storageBytes: $isOrgAdmin === true && $isStorageLimitReached
      },
      orgNavCountsApi.counts
    )
  );
</script>

{#each groups as group (group.labelKey)}
  <Sidebar.Group class="pt-0!">
    {#if group.labelKey}
      <Sidebar.GroupLabel>{$t(group.labelKey)}</Sidebar.GroupLabel>
    {/if}
    <Sidebar.Menu>
      {#each group.items as item (item.testId)}
        <Collapsible.Root open={item.isActive || item.isExpanded} class="group/collapsible">
          {#snippet child({ props })}
            <Sidebar.MenuItem {...props}>
              {#if item.items}
                <Collapsible.Trigger>
                  {#snippet child({ props })}
                    <Sidebar.MenuButton {...props} tooltipContent={item.title} isActive={item.isActive}>
                      {#snippet child({ props })}
                        <HoverableItem>
                          {#snippet children(isHovered)}
                            {#if item.disabled}
                              <span {...props} aria-disabled="true">
                                {#if item.icon}
                                  {@const Icon = item.icon}
                                  <Icon {isHovered} size={16} class="custom" />
                                  <span>{item.title}</span>
                                {:else}
                                  <span>{item.title}</span>
                                {/if}
                              </span>
                            {:else}
                              <a href={item.url} {...props} data-testid={item.testId}>
                                {#if item.icon}
                                  {@const Icon = item.icon}
                                  <Icon {isHovered} size={16} class="custom" />
                                  <span>{item.title}</span>
                                {:else}
                                  <span>{item.title}</span>
                                {/if}
                                <ChevronRightIcon
                                  class="custom ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90"
                                />
                              </a>
                            {/if}
                          {/snippet}
                        </HoverableItem>
                      {/snippet}
                    </Sidebar.MenuButton>
                  {/snippet}
                </Collapsible.Trigger>
              {:else}
                <Sidebar.MenuButton tooltipContent={item.title} isActive={item.isActive}>
                  {#snippet child({ props })}
                    <HoverableItem>
                      {#snippet children(isHovered)}
                        {#if item.disabled}
                          <span {...props} aria-disabled="true">
                            {#if item.icon}
                              {@const Icon = item.icon}
                              <Icon {isHovered} size={16} class="custom" />
                              <span>{item.title}</span>
                            {:else}
                              <span>{item.title}</span>
                            {/if}
                            {#if item.isNew}
                              <Sidebar.MenuBadge class="ui:text-primary ui:bg-primary/10">
                                {$t('automation.tabs.new_badge')}
                              </Sidebar.MenuBadge>
                            {/if}
                          </span>
                        {:else}
                          <a href={item.url} {...props} data-testid={item.testId}>
                            {#if item.icon}
                              {@const Icon = item.icon}
                              <Icon {isHovered} size={16} class="custom" />
                              <span>{item.title}</span>
                            {:else}
                              <span>{item.title}</span>
                            {/if}
                            {#if item.isNew}
                              <Sidebar.MenuBadge class="ui:text-primary ui:bg-primary/10">
                                {$t('automation.tabs.new_badge')}
                              </Sidebar.MenuBadge>
                            {:else if item.upgrade}
                              <ZapIcon {isHovered} size={16} class="ui:text-primary ml-auto" />
                            {:else if item.alert}
                              <CircleAlertIcon
                                class="custom ml-auto size-4"
                                style="color: var(--destructive)"
                                aria-label={$t('org_navigation.storage_full')}
                                data-testid="org-nav-media-storage-alert"
                              />
                            {:else if item.count}
                              <Sidebar.MenuBadge>{formatCompactCount(item.count)}</Sidebar.MenuBadge>
                            {/if}
                          </a>
                        {/if}
                      {/snippet}
                    </HoverableItem>
                  {/snippet}
                </Sidebar.MenuButton>
              {/if}
              {#if item.items}
                <Collapsible.Content>
                  <Sidebar.MenuSub>
                    {#each item.items ?? [] as subItem (subItem.testId)}
                      <Sidebar.MenuSubItem>
                        <Sidebar.MenuSubButton isActive={subItem.isActive}>
                          {#snippet child({ props })}
                            <a href={subItem.url} {...props} data-testid={subItem.testId}>
                              <span>{subItem.title}</span>
                              {#if subItem.isPaid && $isFreePlan}
                                <ZapIcon size={16} class="ui:text-primary ml-auto" />
                              {/if}
                            </a>
                          {/snippet}
                        </Sidebar.MenuSubButton>
                      </Sidebar.MenuSubItem>
                    {/each}
                  </Sidebar.MenuSub>
                </Collapsible.Content>
              {/if}
            </Sidebar.MenuItem>
          {/snippet}
        </Collapsible.Root>
      {/each}
    </Sidebar.Menu>
  </Sidebar.Group>
{/each}
