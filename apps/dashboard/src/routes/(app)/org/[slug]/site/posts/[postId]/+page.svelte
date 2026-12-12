<script lang="ts">
  import * as Page from '@cio/ui/base/page';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import PostEditor from '$features/site/components/posts/post-editor.svelte';
  import { isSiteBuilderEnabled } from '$features/site/utils/feature-flag';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';

  let isEnabled = $state(false);

  $effect(() => {
    if (!$currentOrg.id || $currentOrg.siteName !== page.params.slug) return;

    if (!isSiteBuilderEnabled($currentOrg, page.url)) {
      void goto(resolve(`${$currentOrgPath}/landingpage`, {}));

      return;
    }

    isEnabled = true;
  });
</script>

<svelte:head>
  <title>{$t('site.posts.editor.page_title')} - ClassroomIO</title>
</svelte:head>

<Page.Root class="w-full gap-2 pb-10 md:max-w-6xl lg:mx-auto">
  {#if isEnabled}
    <PostEditor postId={page.params.postId ?? 'new'} />
  {/if}
</Page.Root>
