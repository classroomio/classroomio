<script lang="ts">
  import Search from '@lucide/svelte/icons/search';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import KbWindow from './kb-window.svelte';

  let { asking = true }: { asking?: boolean } = $props();

  const categories = [
    { icon: '💳', title: 'Billing and refunds', count: '3 articles', tone: 'blue' },
    { icon: '🏅', title: 'Certificates', count: '2 articles', tone: 'green' },
    { icon: '🚀', title: 'Getting started', count: '4 articles', tone: 'violet' },
    { icon: '🔐', title: 'Signing in', count: '2 articles', tone: 'orange' },
    { icon: '🎥', title: 'Video lessons', count: '3 articles', tone: 'pink' },
    { icon: '👥', title: 'Teams and seats', count: '5 articles', tone: 'blue' }
  ];
</script>

<KbWindow url="learn.northwind.io/help">
  <div class="kbm-help">
    <div class="kbm-help-top">
      <span class="kbm-brand"><i>N</i>Northwind <small>Help center</small></span>
      <span class="kbm-help-links">Go to academy <em>Log in</em></span>
    </div>
    <div class="kbm-help-hero">
      <h4>How can we help?</h4>
      <div class="kbm-search">
        <Search size={14} />
        <span>{asking ? 'How do I get a refund?' : 'Search 24 articles'}</span>
      </div>
      {#if asking}
        <div class="kbm-answer">
          <span class="kbm-answer-q"><Sparkles size={12} />How do I get a refund?</span>
          <p>
            You can ask for a full refund within 14 days of buying a course, if you have completed less than 30% of it.
            Open Account, then Purchases, and choose Request refund <sup>1</sup>.
          </p>
          <span class="kbm-answer-l">Sources</span>
          <span class="kbm-source"><sup>1</sup>Refunds and cancellations</span>
          <span class="kbm-answer-foot">Answers come only from these help pages</span>
        </div>
      {/if}
    </div>
    <div class="kbm-cats">
      {#each categories as category}
        <div class="kbm-cat kbm-cat-{category.tone}">
          <span aria-hidden="true">{category.icon}</span>
          <b>{category.title}</b>
          <small>{category.count}</small>
        </div>
      {/each}
    </div>
  </div>
</KbWindow>
