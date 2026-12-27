<script lang="ts">
  const calls = [
    { tool: 'search_knowledge', args: '"refund policy"', result: '3 pages' },
    { tool: 'create_lesson_from_kb_page', args: 'Refunds and cancellations', result: 'Draft lesson created' },
    { tool: 'cite_kb_page_in_lesson', args: 'Refund approvals', result: 'Cited' }
  ];
</script>

<div class="kbm-term" aria-hidden="true">
  <div class="kbm-term-top"><img src="/home/images/tools/claude-color.svg" alt="" />Your agent · ClassroomIO MCP</div>
  <p class="kbm-term-ask">Turn our refund policy into a lesson for Support Academy.</p>
  {#each calls as call}
    <div class="kbm-call"><code>{call.tool}</code><span>{call.args}</span><em>{call.result}</em></div>
  {/each}
</div>
