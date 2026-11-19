<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import * as Field from '@cio/ui/base/field';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import AnnouncementSection from './navigation/announcement-section.svelte';
  import { setChromeIssuesContext } from './navigation/chrome-issues-context';
  import CookieSection from './navigation/cookie-section.svelte';
  import FloatingContactSection from './navigation/floating-contact-section.svelte';
  import FooterSection from './navigation/footer-section.svelte';
  import HeaderSection from './navigation/header-section.svelte';
  import { collectChromeIssues } from './navigation/navigation-utils';
  import ProfileSection from './navigation/profile-section.svelte';

  const session = getSiteEditorContext();

  const chrome = $derived(session.chrome);
  const issues = $derived(collectChromeIssues(chrome));
  const statusKey = $derived(`site.navigation.status.${session.chromeStatus}`);

  setChromeIssuesContext(() => issues);
</script>

<div class="flex flex-col gap-4 p-3">
  <div class="flex items-center justify-between gap-2">
    <h2 class="text-sm font-semibold">{$t('site.navigation.heading')}</h2>
    <span
      class={['text-xs', session.chromeStatus === 'error' ? 'ui:text-destructive' : 'ui:text-muted-foreground']}
      role="status"
    >
      {$t(statusKey)}
    </span>
  </div>

  {#if chrome}
    <Field.Group>
      <HeaderSection header={chrome.header} />
      <Field.Separator />
      <AnnouncementSection announcement={chrome.announcement} />
      <Field.Separator />
      <FooterSection footer={chrome.footer} />
      <Field.Separator />
      <CookieSection cookieBanner={chrome.cookieBanner} />
      <Field.Separator />
      <FloatingContactSection floatingContact={chrome.floatingContact} />
      <Field.Separator />
      <ProfileSection profile={chrome.profile} />
    </Field.Group>
  {/if}
</div>
