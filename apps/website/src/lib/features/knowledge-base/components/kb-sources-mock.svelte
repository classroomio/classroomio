<script lang="ts">
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
</script>

<div class="kbm-sync" aria-hidden="true">
  <div class="kbm-sync-row">
    <img src="/home/images/tools/notion.svg" alt="" />
    <p><b>Notion</b><small>Product docs · 42 pages</small></p>
    <span class="kbm-pill-ok">Synced</span>
  </div>
  <div class="kbm-sync-row">
    <img src="/home/images/tools/confluence.svg" alt="" />
    <p><b>Confluence</b><small>Support SOPs · 118 pages</small></p>
    <span class="kbm-pill-ok"><RefreshCw size={11} />Syncing</span>
  </div>
  <div class="kbm-sync-hub"><img src="/home/images/logo.svg" alt="" />Knowledge Base</div>
</div>
