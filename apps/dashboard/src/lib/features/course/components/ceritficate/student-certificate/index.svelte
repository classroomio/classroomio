<script lang="ts">
  import { courseApi } from '$features/course/api';
  import { isFreePlan } from '$lib/utils/store/org';
  import UnlockedCertificate from './unlocked-certificate.svelte';
  import LockedCertificate from './locked-certificate.svelte';

  const isCertificateAvailable = $derived(courseApi.course?.certificate?.isDownloadable === true && !$isFreePlan);
</script>

<div>
  {#if isCertificateAvailable}
    <UnlockedCertificate />
  {:else}
    <LockedCertificate />
  {/if}
</div>
