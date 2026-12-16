<script lang="ts">
  import { OrgOriginalitySettingsPage } from '$features/originality';
  import { t } from '$lib/utils/functions/translations';
</script>

<svelte:head>
  <title>{$t('originality.settings.title')} - ClassroomIO</title>
</svelte:head>

<OrgOriginalitySettingsPage />
