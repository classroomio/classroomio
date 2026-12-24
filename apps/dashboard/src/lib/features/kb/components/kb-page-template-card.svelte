<script lang="ts">
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import type { KbTemplatePickerItem } from '../utils/types';

  interface Props {
    item: KbTemplatePickerItem;
    selected?: boolean;
    onSelect: () => void;
    onUse: () => void;
  }

  let { item, selected = false, onSelect, onUse }: Props = $props();
</script>

<button
  type="button"
  class={cn(
    'group flex w-full min-w-0 flex-col overflow-hidden rounded-lg border text-left transition-colors',
    selected ? 'ui:border-primary ui:ring-primary/30 ring-2' : 'ui:border-border ui:hover:border-primary/50'
  )}
  aria-pressed={selected}
  onclick={onSelect}
  ondblclick={onUse}
>
  <span class="ui:bg-muted relative block aspect-[16/6] w-full overflow-hidden">
    {#if item.coverUrl}
      <img src={item.coverUrl} alt="" class="h-full w-full object-cover" loading="lazy" />
    {/if}
    {#if item.icon}
      <span
        class="ui:bg-background absolute bottom-1.5 left-2 flex h-7 w-7 items-center justify-center rounded-md text-base shadow-sm"
        aria-hidden="true"
      >
        {item.icon}
      </span>
    {/if}
  </span>
  <span class="flex min-w-0 flex-col gap-0.5 px-2.5 py-2">
    <span class="truncate text-[13px] font-medium">{item.title}</span>
    <span class="ui:text-muted-foreground line-clamp-1 text-xs">{item.description}</span>
    <span class="ui:text-muted-foreground/80 text-[11px]">
      {item.source === 'saved'
        ? $t('kb.templates.saved_label')
        : $t('kb.templates.sub_pages', { count: item.subPageTitles.length })}
    </span>
  </span>
</button>
