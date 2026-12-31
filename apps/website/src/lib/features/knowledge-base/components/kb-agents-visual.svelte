<script lang="ts">
  import { loopWhileVisible } from '../in-view';

  let { shown }: { shown: boolean } = $props();

  const PROMPT = 'Turn our refund policy into a lesson for the support academy.';
  const CALLS = [
    { tool: 'search_knowledge', args: '"refund policy"', result: '3 pages found' },
    { tool: 'create_lesson_from_kb_page', args: 'Refund policy', result: 'Draft lesson created' },
    { tool: 'cite_kb_page_in_lesson', args: 'Escalation SOP', result: 'Page cited' }
  ];

  let typed = $state(0);
  let callCount = $state(0);
  let holdTicks = 0;

  function settle() {
    typed = PROMPT.length;
    callCount = CALLS.length;
  }

  function tick() {
    if (typed < PROMPT.length) {
      typed = Math.min(PROMPT.length, typed + 3);
      return;
    }

    holdTicks += 1;
    if (callCount < CALLS.length) {
      if (holdTicks % 8 === 0) callCount += 1;
      return;
    }

    if (holdTicks < 60) return;

    holdTicks = 0;
    typed = 0;
    callCount = 0;
  }
</script>

<div class="kba" class:shown use:loopWhileVisible={{ tick, settle, everyMs: 80 }}>
  <div class="kba-top">
    <span class="kba-app"><img src="/home/images/tools/claude-color.svg" alt="" />Claude</span>
    <span class="kba-mcp"><img src="/home/images/tools/mcp.svg" alt="" />ClassroomIO MCP</span>
  </div>
  <p class="kba-ask">{PROMPT.slice(0, typed)}<i class="kba-caret"></i></p>
  {#each CALLS.slice(0, callCount) as call (call.tool)}
    <div class="kba-call">
      <code>{call.tool}</code>
      <span>{call.args}</span>
      <em>{call.result}</em>
    </div>
  {/each}
</div>

<style>
  .kba {
    width: 100%;
    max-width: 460px;
    min-height: 280px;
    padding: 16px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 18px;
    background: rgba(14, 15, 19, 0.88);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 40px 80px -30px rgba(0, 0, 0, 0.7);
    color: #e7e8ec;
    font-size: 13px;
    opacity: 0;
    transform: translateY(24px);
    transition:
      opacity 0.9s var(--ease) 0.3s,
      transform 0.9s var(--ease) 0.3s;
  }

  .shown.kba {
    opacity: 1;
    transform: none;
  }

  .kba-top {
    display: flex;
    justify-content: space-between;
    margin-bottom: 12px;
    color: #9a9ca5;
    font-size: 11.5px;
  }

  .kba-top span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .kba-top img {
    width: 15px;
    height: 15px;
  }

  .kba-mcp img {
    filter: invert(1);
  }

  .kba-ask {
    min-height: 44px;
    margin: 0 0 10px;
    padding: 10px 12px;
    border-radius: 10px;
    background: #1d1f26;
  }

  .kba-caret {
    display: inline-block;
    width: 1.5px;
    height: 14px;
    margin-left: 1px;
    vertical-align: -2px;
    background: #e7e8ec;
    animation: kba-blink 1s steps(1) infinite;
  }

  @keyframes kba-blink {
    50% {
      opacity: 0;
    }
  }

  .kba-call {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 3px 10px;
    padding: 9px 2px;
    border-top: 1px solid #23252d;
    animation: kba-in 0.5s var(--ease);
  }

  @keyframes kba-in {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }

  .kba-call code {
    color: #8fb0ff;
    font:
      500 12px/1.4 'Geist Mono',
      monospace;
  }

  .kba-call span {
    overflow: hidden;
    color: #b9bbc3;
    font-size: 12px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .kba-call em {
    grid-column: 1 / -1;
    color: #5fd39a;
    font-style: normal;
    font-size: 12px;
  }

  @media (prefers-reduced-motion: reduce) {
    .kba,
    .kba * {
      animation: none !important;
      transition: none !important;
    }
  }
</style>
