<script lang="ts">
  import BadgeCheck from '@lucide/svelte/icons/badge-check';
  import Clock from '@lucide/svelte/icons/clock';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';

  const rows = [
    { title: 'Incident runbook', reason: 'Verification expired', icon: Clock, owner: 'av-a' },
    { title: 'Refunds and cancellations', reason: 'Cited lessons need review', icon: TriangleAlert, owner: 'av-b' },
    { title: 'Code of conduct', reason: 'Verified until 4 Jun', icon: BadgeCheck, owner: 'av-c', ok: true }
  ];
</script>

<div class="kbm-queue" aria-hidden="true">
  <b class="kbm-queue-h">Needs review <em>2</em></b>
  {#each rows as row}
    {@const Icon = row.icon}
    <div class="kbm-queue-row" class:ok={row.ok}>
      <img src="/home/images/{row.owner}.jpg" alt="" />
      <p><b>{row.title}</b><small><Icon size={12} />{row.reason}</small></p>
    </div>
  {/each}
</div>
