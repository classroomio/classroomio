<script lang="ts">
  import type { PageOutlineItem } from '@cio/ui';
  import { t } from '$lib/utils/functions/translations';

  type Props = {
    items: PageOutlineItem[];
  };

  let { items }: Props = $props();

  const HEADER_OFFSET_PX = 80;

  let activeId = $state<string | null>(null);

  $effect(() => {
    const headings = items
      .map((item) => document.getElementById(item.id))
      .filter((element): element is HTMLElement => Boolean(element));

    activeId = items[0]?.id ?? null;
    if (headings.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top);
        const top = visible[0]?.target;

        if (top instanceof HTMLElement) activeId = top.id;
      },
      { rootMargin: `-${HEADER_OFFSET_PX}px 0px -60% 0px`, threshold: [0, 1] }
    );

    for (const heading of headings) observer.observe(heading);

    return () => observer.disconnect();
  });

  function handleSelect(event: MouseEvent, id: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const target = document.getElementById(id);
    if (!target) return;

    event.preventDefault();
    activeId = id;
    history.replaceState(history.state, '', `#${id}`);

    const top = window.scrollY + target.getBoundingClientRect().top - HEADER_OFFSET_PX;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }
</script>

{#if items.length > 0}
  <nav aria-label={$t('kb.site.on_this_page')}>
    <p class="mb-2 text-xs font-semibold text-[var(--landing-fg)]">{$t('kb.site.on_this_page')}</p>
    <ul class="border-l border-[var(--landing-border)]">
      {#each items as item (item.id)}
        {@const isActive = item.id === activeId}
        <li>
          <a
            href={`#${item.id}`}
            aria-current={isActive ? 'location' : undefined}
            class="-ml-px block border-l py-1 text-[13px] leading-snug transition-colors {isActive
              ? 'border-[var(--landing-accent)] text-[var(--landing-fg)]'
              : 'border-transparent text-[var(--landing-fg-muted)] hover:text-[var(--landing-fg)]'}"
            style:padding-left={item.level === 3 ? '1.5rem' : '0.75rem'}
            onclick={(event) => handleSelect(event, item.id)}
          >
            {item.title}
          </a>
        </li>
      {/each}
    </ul>
  </nav>
{/if}
