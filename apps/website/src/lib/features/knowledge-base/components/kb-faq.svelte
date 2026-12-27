<script lang="ts">
  import { KB_FAQS } from '../content';

  let { title = 'Frequently asked questions', lead }: { title?: string; lead?: string } = $props();

  let openIndex = $state(0);

  function toggleItem(index: number, event: MouseEvent) {
    event.preventDefault();
    openIndex = openIndex === index ? -1 : index;
  }
</script>

<section class="cu-faq-sec" id="faq" aria-labelledby="kb-faq-title">
  <div class="cu-wrap">
    <h2 class="cu-h2" id="kb-faq-title" data-rv>{title}</h2>
    {#if lead}<p class="cu-lead" data-rv>{lead}</p>{/if}
    <div class="cu-faq" data-rv>
      {#each KB_FAQS as item, index}
        <details open={openIndex === index}>
          <summary onclick={(event) => toggleItem(index, event)}>{item.question}</summary>
          <p>{item.answer}</p>
        </details>
      {/each}
    </div>
  </div>
</section>
