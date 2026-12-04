<script lang="ts">
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import UseCaseLayout from '$lib/components/use-case-layout.svelte';
  import { getUseCase } from '$lib/data/use-cases';
  import { onMount } from 'svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';

  const useCase = getUseCase('customer-education')!;

  onMount(() => loadPrototypeScripts(['/home/kit.js', '/home/industry.js', '/home/stories.js', '/home/flow.js']));
</script>

<PrototypeHead title={`ClassroomIO | ${useCase.tab}`} description={useCase.heroSub} stylesheets={['/home/kit.css']} />

<main id="top" class="kit">
  <UseCaseLayout {useCase} />
</main>
