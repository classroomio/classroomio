<script lang="ts">
  import { page } from '$app/state';
  interface Props {
    children?: import('svelte').Snippet;
  }

  import * as Page from '@cio/ui/base/page';
  import { OrgSettingsInlineTabs } from '$features/settings/components';
  import { t } from '$lib/utils/functions/translations';

  let { children }: Props = $props();

  const isWidePage = $derived(
    page.url.pathname.endsWith('/settings/emails') || page.url.pathname.endsWith('/settings/billing')
  );

  const showOrgSettingsTabs = $derived(
    page.url.pathname.endsWith('/settings/org') ||
      page.url.pathname.endsWith('/settings/customize-lms') ||
      page.url.pathname.endsWith('/settings/domains') ||
      page.url.pathname.endsWith('/settings/teams')
  );
</script>

<Page.Root
  class={`w-full gap-2 pb-10 lg:mx-auto ${isWidePage ? 'md:max-w-6xl 2xl:max-w-[1600px]' : 'md:max-w-3xl'}`}
>
  {#if showOrgSettingsTabs}
    <Page.Header class="my-1 py-1">
      <Page.HeaderContent>
        <Page.Title>{$t('settings.organization.organization_profile.heading')}</Page.Title>
        <Page.Subtitle>{$t('settings.organization.page_subtitle')}</Page.Subtitle>
      </Page.HeaderContent>
    </Page.Header>

    <OrgSettingsInlineTabs />
  {/if}

  {@render children?.()}
</Page.Root>
