<script lang="ts">
  import { onMount } from 'svelte';
  import type { TSiteChrome } from '@cio/utils/validation/site';
  import LandingButton from '../../org-landing-page/landing-button.svelte';
  import { getSiteRenderContext } from '../context';

  interface Props {
    banner: TSiteChrome['cookieBanner'];
    onConsent?: (choice: 'accept' | 'reject' | 'customise') => void;
  }

  let { banner, onConsent }: Props = $props();

  const ctx = getSiteRenderContext();

  const CONSENT_COOKIE = 'cio_site_consent';
  const CONSENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

  let mounted = $state(false);
  let decided = $state(false);

  onMount(() => {
    decided = !ctx.editing && document.cookie.split('; ').some((entry) => entry.startsWith(CONSENT_COOKIE + '='));
    mounted = true;
  });

  const privacyHref = $derived(ctx.href(banner.privacyLink));

  function choose(choice: 'accept' | 'reject' | 'customise') {
    onConsent?.(choice);

    if (choice === 'customise') return;

    decided = true;

    if (ctx.editing) return;

    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie =
      CONSENT_COOKIE + '=' + choice + '; Path=/; Max-Age=' + CONSENT_MAX_AGE_SECONDS + '; SameSite=Lax' + secure;
  }
</script>

{#if banner.enabled && mounted && !decided}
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
