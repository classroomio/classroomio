<script lang="ts">
  import type { TSiteFooter } from '@cio/utils/validation/site';
  import type { OrgLandingPageFooterConfig } from '../../org-landing-page/types';
  import LandingPageFooter from '../../org-landing-page/landing-page-footer.svelte';
  import QuartzFooter from '../../org-landing-page/quartz/footer.svelte';
  import { getSiteRenderContext } from '../context';

  let { footer, orgName, logoUrl }: { footer: TSiteFooter; orgName?: string; logoUrl?: string } = $props();

  const ctx = getSiteRenderContext();

  const config = $derived<OrgLandingPageFooterConfig>({
    brand: {
      tagline: footer.brand?.tagline,
      copyright: footer.brand?.copyright,
      socials: footer.brand?.socials ?? []
    },
    columns: (footer.columns ?? []).map((column) => {
      const ctaHref = ctx.href(column.cta?.link);

      return {
        id: column.id,
        heading: column.heading,
        links: (column.links ?? []).map((link) => ({
          id: link.id,
          label: link.label,
          href: ctx.href(link.link) ?? '#'
        })),
        cta: column.cta && ctaHref ? { label: column.cta.label, href: ctaHref } : undefined
      };
    }),
    bottom: footer.bottom
      ? {
          text: footer.bottom.text,
          links: (footer.bottom.links ?? []).map((link) => ({
            id: link.id,
            label: link.label,
            href: ctx.href(link.link) ?? '#'
          }))
        }
      : undefined
  });

  const name = $derived(orgName ?? ctx.orgName);
  const logo = $derived(logoUrl ?? ctx.logoUrl);
  const variant = $derived(ctx.themeVariants ? ctx.theme : 'minimal');
</script>

{#if variant === 'quartz'}
  <QuartzFooter orgName={name} logoUrl={logo} footer={config} />
{:else}
  <LandingPageFooter orgName={name} logoUrl={logo} footer={config} {variant} />
{/if}
