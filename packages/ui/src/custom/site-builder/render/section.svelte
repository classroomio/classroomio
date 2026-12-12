<script lang="ts">
  import type { TSiteSection } from '@cio/utils/validation/site';
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import { revealOnScroll } from './animate';
  import Block from './block.svelte';
  import NodeFrame from './node-frame.svelte';
  import SectionDecoration from './section-decoration.svelte';
  import {
    COLUMN_GRID_CLASS,
    SECTION_SPACE_CLASS,
    backgroundClasses,
    columnLayoutVars,
    hiddenClasses,
    paddingClasses,
    widthClasses
  } from './section-style';

  let { section }: { section: TSiteSection } = $props();

  const ctx = getSiteRenderContext();

  const style = $derived(section.style);
  const background = $derived(style?.background);
  const imageBackground = $derived(typeof background === 'object' && background !== null ? background : undefined);
  const columns = $derived(section.columns ?? []);
  const gridStyle = $derived(columns.length > 1 ? columnLayoutVars(section.layout, columns.length) : undefined);
</script>

<NodeFrame id={section.id} kind="section">
  <section
    id={section.anchor}
    class={cn(
      'ui:@container ui:relative ui:w-full ui:overflow-x-clip',
      SECTION_SPACE_CLASS,
      backgroundClasses(background),
      paddingClasses(style?.paddingY),
      hiddenClasses(section.hidden)
    )}
    use:revealOnScroll={ctx.editing ? undefined : style?.animation}
  >
    {#if imageBackground}
      <div
        class="ui:absolute ui:inset-0 ui:bg-cover ui:bg-center"
        style:background-image={'url("' + encodeURI(imageBackground.image.url) + '")'}
        role="presentation"
      ></div>
      <div
        class="ui:absolute ui:inset-0 ui:bg-[var(--landing-dark-bg)]"
        style:opacity={imageBackground.overlay}
        aria-hidden="true"
      ></div>
    {/if}
    {#if style?.decoration && style.decoration !== 'none'}
      <SectionDecoration decoration={style.decoration} />
    {/if}
    <div class={cn('ui:relative', widthClasses(style?.width))}>
      <div class={columns.length > 1 ? COLUMN_GRID_CLASS : 'ui:grid ui:grid-cols-1'} style={gridStyle}>
        {#each columns as column (column.id)}
          <NodeFrame id={column.id} kind="column">
            <div
              class={cn(
                'ui:flex ui:min-w-0 ui:flex-col ui:gap-6',
                columns.length > 1 && 'ui:@container',
                hiddenClasses(column.hidden)
              )}
              id={column.anchor}
            >
              {#each column.blocks as block (block.id)}
                <Block {block} />
              {/each}
            </div>
          </NodeFrame>
        {/each}
      </div>
    </div>
  </section>
</NodeFrame>
