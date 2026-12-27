<script lang="ts">
  import CircleAlert from '@lucide/svelte/icons/circle-alert';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
</script>

<div class="kbm-flow" aria-hidden="true">
  <div class="kbm-card">
    <span class="kbm-card-k">Knowledge Base · Refunds and cancellations</span>
    <p class="kbm-strike">Refunds within <s>14 days</s> <ins>30 days</ins> of purchase.</p>
    <small>Edited by Maya Chen · synced from Notion</small>
  </div>
  <div class="kbm-arrow"></div>
  <div class="kbm-card">
    <span class="kbm-card-k"><TriangleAlert size={12} />Lessons to review</span>
    <span class="kbm-flag">Refunds, step by step <em>Support Academy</em></span>
    <span class="kbm-flag">Handling billing tickets <em>Agent onboarding</em></span>
  </div>
  <div class="kbm-arrow"></div>
  <div class="kbm-card kbm-mail">
    <CircleAlert size={14} />
    <p><b>Needs review</b><small>Refunds and cancellations · cited lessons need review</small></p>
  </div>
</div>
