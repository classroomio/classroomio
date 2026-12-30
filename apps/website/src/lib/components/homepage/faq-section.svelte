<script lang="ts">
  import { FAQ_ITEMS } from '$lib/data/homepage-data';

  interface Props {
    items?: { question: string; answer: string; open?: boolean }[];
    lead?: string;
  }

  let { items = FAQ_ITEMS, lead = 'Got questions? Here is everything you need to know about getting started.' }: Props =
    $props();

  let openIndex = $state(
    Math.max(
      0,
      items.findIndex((item) => item.open)
    )
  );

  function toggleItem(index: number, event: MouseEvent) {
    event.preventDefault();
    openIndex = openIndex === index ? -1 : index;
  }
</script>

<section class="cu-faq-sec" id="faq" aria-labelledby="faq-title">
  <div class="cu-wrap">
    <h2 class="cu-h2" id="faq-title" data-split data-rv>Frequently asked questions</h2>
    <p class="cu-lead" data-in data-rv>{lead}</p>
    <div class="cu-faq" data-in data-rv>
      {#each items as item, index}
        <details open={openIndex === index}>
          <summary onclick={(event) => toggleItem(index, event)}>{item.question}</summary>
          <p>{item.answer}</p>
        </details>
      {/each}
    </div>
  </div>
</section>
