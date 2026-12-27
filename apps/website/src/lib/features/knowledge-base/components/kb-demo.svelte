<script lang="ts">
  import { onMount } from 'svelte';
  import KbAppMock from './kb-app-mock.svelte';
  import KbHelpCenterMock from './kb-help-center-mock.svelte';
  import KbLessonMock from './kb-lesson-mock.svelte';

  const TABS = [
    { key: 'write', label: 'Write the page', caption: 'Your team writes in the same block editor as your lessons.' },
    {
      key: 'publish',
      label: 'Publish the help center',
      caption: 'Public spaces become a branded help center with Ask AI.'
    },
    { key: 'teach', label: 'Teach from it', caption: 'Lessons cite the page, so they are flagged when it changes.' },
    { key: 'change', label: 'Change it safely', caption: 'Edit the page and the lessons built on it ask for review.' }
  ] as const;

  const CYCLE_MS = 5200;

  let active = $state(0);
  let autoplay = $state(true);

  let tabButtons: HTMLButtonElement[] = $state([]);

  function select(index: number) {
    active = index;
    autoplay = false;
  }

  function handleKeydown(event: KeyboardEvent) {
    const stepByKey: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
    const step = stepByKey[event.key];
    if (!step) return;

    event.preventDefault();
    const nextIndex = (active + step + TABS.length) % TABS.length;
    select(nextIndex);
    tabButtons[nextIndex]?.focus();
  }

  onMount(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const timer = setInterval(() => {
      if (autoplay) active = (active + 1) % TABS.length;
    }, CYCLE_MS);

    return () => clearInterval(timer);
  });
</script>

<div class="kb-demo">
  <div class="kb-demo-tabs" role="tablist" aria-label="See the Knowledge Base in action">
    {#each TABS as tab, index}
      <button
        bind:this={tabButtons[index]}
        type="button"
        role="tab"
        id="kb-demo-tab-{tab.key}"
        class="kb-demo-tab"
        class:on={active === index}
        aria-selected={active === index}
        aria-controls="kb-demo-panel"
        tabindex={active === index ? 0 : -1}
        onclick={() => select(index)}
        onkeydown={handleKeydown}
      >
        <span class="kb-demo-n">{String(index + 1).padStart(2, '0')}</span>
        {tab.label}
        {#if active === index && autoplay}<i class="kb-demo-bar" style="--ms:{CYCLE_MS}ms"></i>{/if}
      </button>
    {/each}
  </div>
  <div class="kb-demo-stage" id="kb-demo-panel" role="tabpanel" aria-labelledby="kb-demo-tab-{TABS[active].key}">
    {#if TABS[active].key === 'write'}
      <KbAppMock />
    {:else if TABS[active].key === 'publish'}
      <KbHelpCenterMock />
    {:else if TABS[active].key === 'teach'}
      <KbLessonMock drift={false} />
    {:else}
      <KbAppMock drift />
    {/if}
  </div>
  <p class="kb-demo-cap" aria-live="polite">{TABS[active].caption}</p>
</div>
