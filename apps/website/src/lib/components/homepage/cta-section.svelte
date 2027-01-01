<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title?: Snippet;
    sub?: string;
    signup?: { label: string; href: string };
  }

  let {
    title,
    sub = 'Start free, or talk to us if you want a hand setting things up.',
    signup = { label: 'Start for free', href: '/signup' }
  }: Props = $props();
</script>

<section class="fx" id="create" aria-label="Start with ClassroomIO">
  <div class="fx-copy">
    <h2 class="h2" data-split data-rv>
      {#if title}
        {@render title()}
      {:else}
        Ready to help<br /> customers get more<br /> <span class="tone">from your product?</span>
      {/if}
    </h2>
    <p class="sub" data-in data-rv>{sub}</p>
    <div class="fx-ctas" data-in data-rv>
      <a class="btn btn-blue btn-lg" href={signup.href}>{signup.label}</a><a
        class="btn btn-line btn-lg"
        href="https://cal.com/classroomio/demo">Book a demo</a
      >
    </div>
  </div>
  <div
    class="fx-stage"
    id="fx-stage"
    role="img"
    aria-label="Documents, videos, slides, images, SCORM packages and AI agents flowing into ClassroomIO and coming out as a course plan, lessons and quizzes, a branded academy and certificates"
  >
    <svg class="fx-svg" id="fx-svg" aria-hidden="true"></svg>
    <span class="fx-tip" id="fx-tip"></span>
  </div>
</section>
