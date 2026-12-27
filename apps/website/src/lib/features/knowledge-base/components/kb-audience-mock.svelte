<script lang="ts">
  import Lock from '@lucide/svelte/icons/lock';
  import Globe from '@lucide/svelte/icons/globe';
  import GraduationCap from '@lucide/svelte/icons/graduation-cap';

  const rows = [
    {
      icon: Lock,
      name: 'Team handbook',
      who: 'Your team only',
      badge: 'Team',
      pages: 'SOPs, escalation, refund approvals'
    },
    {
      icon: GraduationCap,
      name: 'Student handbook',
      who: 'Signed-in members',
      badge: 'Members',
      pages: 'Office hours, grading, code of conduct'
    },
    {
      icon: Globe,
      name: 'Help center',
      who: 'Anyone on the web',
      badge: 'Public',
      pages: 'Billing, certificates, getting started'
    }
  ];
</script>

<div class="kbm-aud-list" aria-hidden="true">
  {#each rows as row}
    {@const Icon = row.icon}
    <div class="kbm-aud-row">
      <span class="kbm-aud-ic kbm-aud-{row.badge.toLowerCase()}"><Icon size={15} /></span>
      <p><b>{row.name}</b><small>{row.pages}</small></p>
      <span class="kbm-aud kbm-aud-{row.badge.toLowerCase()}">{row.who}</span>
    </div>
  {/each}
</div>
