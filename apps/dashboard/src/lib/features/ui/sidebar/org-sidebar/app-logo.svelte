<script lang="ts">
  import * as Avatar from '@cio/ui/base/avatar';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { currentOrg, currentOrgPlan } from '$lib/utils/store/org';
  import { Badge } from '@cio/ui/base/badge';
  import { getPlanBannerTheme } from '$features/settings/utils/billing-usage-utils';
  import { PLAN_NAMES, PLAN } from '@cio/utils/plans';
  import { BRAND_ROOT_DOMAIN, TENANT_ROOT_DOMAIN } from '@cio/utils/constants';

  const plan = $derived($currentOrgPlan?.planName || PLAN.BASIC);
  const planTheme = $derived(getPlanBannerTheme(plan));
  const planBadgeStyle = $derived(
    `background-color: ${planTheme.background}; color: ${planTheme.foreground}; border-color: transparent`
  );
  const utmSource = $derived(
    $currentOrg.customDomain ||
      ($currentOrg.siteName ? `${$currentOrg.siteName}.${TENANT_ROOT_DOMAIN}` : BRAND_ROOT_DOMAIN)
  );
</script>

<Sidebar.Menu>
  <Sidebar.MenuItem>
    <Sidebar.MenuButton
      size="sm"
      class="ui:data-[state=open]:bg-sidebar-accent ui:data-[state=open]:text-sidebar-accent-foreground"
    >
      {#snippet child({ props })}
        <a
          href="https://{BRAND_ROOT_DOMAIN}?utm_source={utmSource}"
          target="_blank"
          rel="noopener noreferrer"
          {...props}
        >
          <Avatar.Root class="flex size-6 items-center justify-center">
            <Avatar.Image src="/logo-192.png" alt="ClassroomIO logo" />
          </Avatar.Root>

          <span class="truncate font-normal">ClassroomIO</span>
          <Badge variant="outline" class="capitalize" style={planBadgeStyle}>
            {PLAN_NAMES[plan] || plan}
          </Badge>
        </a>
      {/snippet}
    </Sidebar.MenuButton>
  </Sidebar.MenuItem>
</Sidebar.Menu>
