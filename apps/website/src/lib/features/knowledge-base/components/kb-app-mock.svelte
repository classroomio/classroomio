<script lang="ts">
  import BadgeCheck from '@lucide/svelte/icons/badge-check';
  import BookOpen from '@lucide/svelte/icons/book-open';
  import CircleAlert from '@lucide/svelte/icons/circle-alert';
  import Globe from '@lucide/svelte/icons/globe';
  import Search from '@lucide/svelte/icons/search';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
  import KbWindow from './kb-window.svelte';

  let { drift = false }: { drift?: boolean } = $props();

  const spaces = [
    { icon: '📘', name: 'Team handbook', badge: 'Team', pages: ['Support escalation', 'Refund approvals'] },
    { icon: '🎓', name: 'Student handbook', badge: 'Members', pages: ['Office hours'] },
    {
      icon: '🌐',
      name: 'Help center',
      badge: 'Public',
      pages: ['Refunds and cancellations', 'Download your certificate']
    }
  ];
</script>

<KbWindow url="learn.northwind.io/kb">
  <div class="kbm-app">
    <aside class="kbm-side" aria-hidden="true">
      <b class="kbm-side-h">Knowledge Base</b>
      <span class="kbm-nav"><Search size={13} />Search</span>
      <span class="kbm-nav"><CircleAlert size={13} />Needs review <em>2</em></span>
      <span class="kbm-nav"><Globe size={13} />Help site</span>
      <span class="kbm-side-l">Spaces</span>
      {#each spaces as space}
        <span class="kbm-space"
          >{space.icon}
          {space.name}<small class="kbm-aud kbm-aud-{space.badge.toLowerCase()}">{space.badge}</small></span
        >
        {#each space.pages as pageName}
          <span class="kbm-page" class:on={pageName === 'Refunds and cancellations'}>{pageName}</span>
        {/each}
      {/each}
    </aside>
    <div class="kbm-doc">
      <div class="kbm-cover"></div>
      <span class="kbm-emoji" aria-hidden="true">💳</span>
      <h4 class="kbm-title">Refunds and cancellations</h4>
      <div class="kbm-meta">
        <span><img src="/home/images/av-b.jpg" alt="" />Maya Chen</span>
        <span class="kbm-ok"><BadgeCheck size={13} />Verified until 22 Mar</span>
        <span><Globe size={13} />On help site</span>
        <span><BookOpen size={13} />Used in 2 lessons</span>
      </div>
      {#if drift}
        <div class="kbm-drift">
          <TriangleAlert size={14} />
          <p>
            <b>1 block changed since lessons cited it.</b> 2 lessons in Support Academy were written from the earlier version.
          </p>
          <span class="kbm-btn">Review lessons</span>
        </div>
      {/if}
      <p class="kbm-h">When you can get a refund</p>
      <p class="kbm-p" class:kbm-changed={drift}>
        Self-paced courses can be refunded within <b>{drift ? '30' : '14'} days</b> of purchase, as long as less than 30
        percent of the lessons are complete.
      </p>
      <p class="kbm-h">How to ask for a refund</p>
      <ol class="kbm-ol">
        <li>Open <b>Account</b>, then <b>Purchases</b>.</li>
        <li>Choose <b>Request refund</b> and tell us why.</li>
      </ol>
    </div>
  </div>
</KbWindow>
