<script lang="ts">
  import { onMount } from 'svelte';

  let { shown }: { shown: boolean } = $props();

  const SPACES = [
    {
      icon: '📘',
      name: 'Team handbook',
      pages: [
        { key: 'escalation', title: 'Escalation SOP' },
        { key: 'tone', title: 'Brand voice' }
      ]
    },
    {
      icon: '🌐',
      name: 'Help center',
      pages: [
        { key: 'refund', title: 'Refund policy' },
        { key: 'cert', title: 'Certificates' }
      ]
    }
  ];

  const LESSONS = [
    { key: 'welcome', title: 'Welcome' },
    { key: 'refund', title: 'Handling refunds' },
    { key: 'escalation', title: 'When to escalate' },
    { key: 'quiz', title: 'Final quiz' }
  ];

  const LINKS = ['refund', 'escalation'];

  let root: HTMLDivElement;
  let paths = $state<{ key: string; d: string }[]>([]);

  function measure() {
    const bounds = root.getBoundingClientRect();
    paths = LINKS.map((key) => {
      const from = root.querySelector<HTMLElement>(`[data-from="${key}"]`)!.getBoundingClientRect();
      const to = root.querySelector<HTMLElement>(`[data-to="${key}"]`)!.getBoundingClientRect();
      const startX = from.right - bounds.left;
      const startY = from.top + from.height / 2 - bounds.top;
      const endX = to.left - bounds.left;
      const endY = to.top + to.height / 2 - bounds.top;
      const bend = (endX - startX) / 2;

      return { key, d: `M${startX} ${startY} C${startX + bend} ${startY} ${endX - bend} ${endY} ${endX} ${endY}` };
    });
  }

  onMount(() => {
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);

    return () => observer.disconnect();
  });
</script>

<div class="kbc" class:shown bind:this={root}>
  <div class="kbc-panel kbc-tree">
    <span class="kbc-k">Knowledge Base</span>
    {#each SPACES as space}
      <span class="kbc-space">{space.icon} {space.name}</span>
      {#each space.pages as page}
        <span class="kbc-row" class:linked={LINKS.includes(page.key)} data-from={page.key}>{page.title}</span>
      {/each}
    {/each}
  </div>

  <svg class="kbc-lines" aria-hidden="true">
    {#each paths as path, index (path.key)}
      <path class="kbc-line" d={path.d} pathLength="1" style="--i:{index}" />
      <path class="kbc-flow" d={path.d} pathLength="1" style="--i:{index}" />
    {/each}
  </svg>

  <div class="kbc-panel kbc-course">
    <span class="kbc-k">Customer success academy</span>
    {#each LESSONS as lesson, index}
      <span class="kbc-row kbc-lesson" class:linked={LINKS.includes(lesson.key)} data-to={lesson.key}>
        <i>{index + 1}</i>{lesson.title}
        {#if LINKS.includes(lesson.key)}<em>Cites a page</em>{/if}
      </span>
    {/each}
  </div>
</div>

<style>
  .kbc {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 72px;
    width: 100%;
    max-width: 620px;
  }

  .kbc-panel {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 230px;
    padding: 14px 12px;
    border: 1px solid rgba(255, 255, 255, 0.6);
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.93);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 30px 60px -30px rgba(5, 10, 40, 0.55);
    font-size: 12.5px;
    opacity: 0;
    transform: translateY(20px);
    transition:
      opacity 0.8s var(--ease) 0.3s,
      transform 0.8s var(--ease) 0.3s;
  }

  .kbc-course {
    transition-delay: 0.45s;
  }

  .shown .kbc-panel {
    opacity: 1;
    transform: none;
  }

  .kbc-k {
    padding: 0 8px 6px;
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
  }

  .kbc-space {
    padding: 6px 8px 2px;
    font-weight: 600;
  }

  .kbc-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    padding: 0 8px 0 22px;
    border-radius: 7px;
    color: #50535b;
    transition:
      background 0.5s var(--ease) 1.2s,
      color 0.5s var(--ease) 1.2s;
  }

  .kbc-lesson {
    padding-left: 8px;
  }

  .kbc-lesson i {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--panel);
    font-style: normal;
    font-size: 10px;
  }

  .kbc-lesson em {
    margin-left: auto;
    padding: 1px 6px;
    border-radius: 99px;
    background: var(--blue-t);
    color: var(--blue);
    font-style: normal;
    font-size: 10px;
  }

  .shown .kbc-row.linked {
    background: var(--blue-t);
    color: var(--blue);
    font-weight: 500;
  }

  .kbc-lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }

  .kbc-line,
  .kbc-flow {
    fill: none;
    stroke-linecap: round;
  }

  .kbc-line {
    stroke: rgba(255, 255, 255, 0.85);
    stroke-width: 2;
    stroke-dasharray: 1;
    stroke-dashoffset: 1;
    transition: stroke-dashoffset 1.2s var(--ease);
    transition-delay: calc(0.9s + var(--i) * 0.25s);
  }

  .shown .kbc-line {
    stroke-dashoffset: 0;
  }

  .kbc-flow {
    stroke: #8fb0ff;
    stroke-width: 3;
    stroke-dasharray: 0.08 0.92;
    opacity: 0;
    transition: opacity 0.4s 2.2s;
    animation: kbc-flow 2.4s linear infinite;
    animation-delay: calc(var(--i) * -1.2s);
  }

  .shown .kbc-flow {
    opacity: 1;
  }

  @keyframes kbc-flow {
    from {
      stroke-dashoffset: 1;
    }
    to {
      stroke-dashoffset: 0;
    }
  }

  @media (max-width: 640px) {
    .kbc {
      flex-direction: column;
      gap: 40px;
    }

    .kbc-panel {
      width: 100%;
    }

    .kbc-lines {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .kbc-flow {
      animation: none;
      display: none;
    }
  }
</style>
