<script lang="ts">
  import type { TSiteChrome } from '@cio/utils/validation/site';
  import LandingButton from '../../org-landing-page/landing-button.svelte';
  import { getSiteRenderContext } from '../context';

  interface Props {
    banner: TSiteChrome['cookieBanner'];
    onConsent?: (choice: 'accept' | 'reject' | 'customise') => void;
  }

  let { banner, onConsent }: Props = $props();

  const ctx = getSiteRenderContext();

  let decided = $state(false);

  const privacyHref = $derived(ctx.href(banner.privacyLink));

  function choose(choice: 'accept' | 'reject' | 'customise') {
    onConsent?.(choice);
    if (choice !== 'customise') decided = true;
  }
</script>

{#if banner.enabled && !decided}
  <div
    role="dialog"
    aria-label={banner.title || ctx.label('cookieTitle')}
    class="ui:fixed ui:bottom-4 ui:left-4 ui:z-50 ui:max-w-md ui:border ui:border-[var(--landing-border)] ui:bg-[var(--landing-card)] ui:p-5 ui:text-[var(--landing-fg)] ui:shadow-xl ui:rounded-[var(--landing-radius-card)]"
  >
    <p class="ui:m-0 ui:text-base ui:font-semibold">{banner.title || ctx.label('cookieTitle')}</p>
    {#if banner.text}
      <p class="ui:m-0 ui:mt-2 ui:text-sm ui:leading-relaxed ui:text-[var(--landing-fg-muted)]">
        {banner.text}
        {#if privacyHref}
          <a href={privacyHref} class="ui:underline">{ctx.label('privacyPolicy')}</a>
        {/if}
      </p>
    {/if}
    <div class="ui:mt-4 ui:flex ui:flex-wrap ui:gap-2">
      <LandingButton size="sm" onclick={() => choose('accept')}>{ctx.label('cookieAccept')}</LandingButton>
      <LandingButton size="sm" variant="secondary" onclick={() => choose('reject')}
        >{ctx.label('cookieReject')}</LandingButton
      >
      <LandingButton size="sm" variant="tertiary" onclick={() => choose('customise')}
        >{ctx.label('cookieCustomise')}</LandingButton
      >
    </div>
  </div>
{/if}
