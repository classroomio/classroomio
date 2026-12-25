<script lang="ts">
  import { updated } from '$app/state';
  import { toast } from '@cio/ui/base/sonner';
  import { t } from '$lib/utils/functions/translations';
  import { onMount } from 'svelte';
  import AppVersionReloadButton from './app-version-reload-button.svelte';
  import { checkForNewerBuild, markAppStarted, stopPreloadingLinks } from './utils/stale-build';

  const UPDATE_TOAST_ID = 'app-version-update';

  function showUpdateToast() {
    toast.info(t.get('common.app_update.title'), {
      id: UPDATE_TOAST_ID,
      duration: Number.POSITIVE_INFINITY,
      position: 'bottom-right',
      description: t.get('common.app_update.description'),
      action: AppVersionReloadButton
    });
  }

  onMount(() => {
    markAppStarted();

    function handleVisibilityChange() {
      if (document.visibilityState !== 'visible') {
        return;
      }

      void checkForNewerBuild();
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  });

  $effect(() => {
    if (!updated.current) {
      return;
    }

    stopPreloadingLinks();
    showUpdateToast();
  });
</script>
