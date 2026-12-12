<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockHeader from '../primitives/block-header.svelte';
  import SiteIcon from '../primitives/site-icon.svelte';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'comparison'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const columns = $derived([
    { key: 'left', column: props.left, positive: false },
    { key: 'right', column: props.right, positive: true }
  ]);
</script>

<div class="ui:flex ui:flex-col ui:gap-10">
  <BlockHeader eyebrow={props.eyebrow} title={props.title} align="center" />

  <div class="ui:grid ui:gap-4 ui:@[700px]:grid-cols-2">
    {#each columns as { key, column, positive } (key)}
      <div class={cn(t.card, positive && 'ui:border-[var(--landing-accent)] ui:bg-[var(--landing-panel-bg-accent)]')}>
        <h3 class={t.cardTitle}>{ctx.text(column?.heading, 'placeholderTitle')}</h3>
        <ul class="ui:m-0 ui:mt-4 ui:flex ui:list-none ui:flex-col ui:gap-3 ui:p-0">
          {#each column?.points ?? [] as point, index (index)}
            <li class="ui:flex ui:items-start ui:gap-2.5 ui:text-sm ui:text-[var(--landing-fg)]">
              <SiteIcon
                name={positive ? 'check' : 'x'}
                class={cn(
                  'ui:mt-0.5 ui:size-4 ui:shrink-0',
                  positive ? 'ui:text-[var(--landing-accent)]' : 'ui:text-[var(--landing-fg-faint)]'
                )}
              />
              {point}
            </li>
          {/each}
        </ul>
      </div>
    {/each}
  </div>
</div>
