<script lang="ts">
  import BookOpen from '@lucide/svelte/icons/book-open';
  import Plus from '@lucide/svelte/icons/plus';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
  import KbWindow from './kb-window.svelte';

  let { drift = true }: { drift?: boolean } = $props();
</script>

<KbWindow url="app.classroomio.com/courses/support-academy">
  <div class="kbm-lesson">
    <aside class="kbm-lesson-side" aria-hidden="true">
      <span class="kbm-course"><small>Course</small><b>Support Academy</b></span>
      <span class="kbm-side-l">Week 1: Foundations</span>
      <span class="kbm-page on">Refunds, step by step</span>
      <span class="kbm-page">When to escalate</span>
      <span class="kbm-page">Field safety basics</span>
    </aside>
    <div class="kbm-lesson-main">
      <h4 class="kbm-title sm">Refunds, step by step</h4>
      {#if drift}
        <div class="kbm-drift">
          <TriangleAlert size={14} />
          <p><b>"Refunds and cancellations" changed</b> since this lesson cited it (1 block changed).</p>
          <span class="kbm-btn">Open page</span>
          <span class="kbm-btn ghost">Mark reviewed</span>
        </div>
      {/if}
      <div class="kbm-video" aria-hidden="true"><i></i></div>
      <div class="kbm-sources">
        <span class="kbm-answer-l">Sources · lesson settings</span>
        <small>Knowledge Base pages this lesson was written from.</small>
        <span class="kbm-source-row"><BookOpen size={13} />Refunds and cancellations</span>
        <span class="kbm-source-row"><BookOpen size={13} />Refund approvals</span>
        <span class="kbm-btn ghost"><Plus size={12} />Cite a page</span>
      </div>
    </div>
  </div>
</KbWindow>
