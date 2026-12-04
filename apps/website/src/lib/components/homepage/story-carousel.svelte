<script lang="ts">
  import SenjaEmbed from '$lib/components/senja-embed.svelte';

  interface Props {
    heading?: string;
    toneWord: string;
    sectionClass?: string;
  }

  let { heading = 'See what people say about', toneWord, sectionClass = 'ab-sec' }: Props = $props();
</script>

<section class={sectionClass} id="story" aria-label="Customer stories">
  <h2 class="h2 story-h" data-split data-rv>{heading} <span class="tone">{toneWord}</span></h2>
  <div data-in data-rv>
    <SenjaEmbed id="3e847d7a-13d3-483e-8a71-5b35273dcc6c" />
  </div>
</section>
