<script lang="ts">
  import type { TSiteHeader } from '@cio/utils/validation/site';
  import type { LandingLearnerAccount, LandingNavAuthAction } from '../../org-landing-page/types';
  import { getSiteRenderContext } from '../context';
  import { toThemeNavItems } from './nav-items';
  import { THEME_COMPONENTS } from './theme-components';

  interface Props {
    header: TSiteHeader;
    authAction?: LandingNavAuthAction;
    learnerAccount?: LandingLearnerAccount;
  }

  let { header, authAction, learnerAccount }: Props = $props();

  const ctx = getSiteRenderContext();

  const Nav = $derived(THEME_COMPONENTS[ctx.theme].nav);
  const navItems = $derived(toThemeNavItems(header, (link) => ctx.href(link)));
  const ctaHref = $derived(ctx.href(header.cta?.link));
  const resolvedAuthAction = $derived(
    authAction ?? (header.cta && ctaHref ? { label: header.cta.label, href: ctaHref } : undefined)
  );
</script>

<Nav
  orgName={ctx.orgName}
  logoUrl={header.logo.image?.url ?? ctx.logoUrl}
  {navItems}
  authAction={resolvedAuthAction}
  {learnerAccount}
/>
