<script lang="ts">
  import RecordingCourseDossier from '$lib/components/homepage/recording-course-dossier.svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import UseCaseLayout from '$lib/components/use-case-layout.svelte';
  import { getUseCase } from '$lib/data/use-cases';
  import { onMount } from 'svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';

  const useCase = getUseCase('certification-programs')!;

  onMount(() => loadPrototypeScripts(['/home/kit.js', '/home/stories.js', '/home/flow.js']));
</script>

<PrototypeHead />

<main id="top" class="kit">
  <UseCaseLayout {useCase}>
    {#snippet afterFeatures()}
      <RecordingCourseDossier initialSegmentId="certification" />
    {/snippet}
  </UseCaseLayout>
</main>
