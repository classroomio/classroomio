<script lang="ts">
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import type { Snippet } from 'svelte';
  import { Button } from '@cio/ui/base/button';
  import { SafeHtmlContent } from '@cio/ui/custom/safe-html-content';
  import { t } from '$lib/utils/functions/translations';
  import type { KbTemplatePickerItem } from '../utils/types';

  interface Props {
    item: KbTemplatePickerItem;
    loading: boolean;
    disabled: boolean;
    onUse: () => void;
    /** Shown above the Use template button, such as a destination picker. */
    options?: Snippet;
    /** One line above the Use template button. */
    note?: string;
  }

  let { item, loading, disabled, onUse, options, note }: Props = $props();
</script>

<div class="flex min-h-0 flex-1 flex-col">
  <div class="min-h-0 flex-1 overflow-y-auto">
    {#if item.coverUrl}
      <img src={item.coverUrl} alt="" class="aspect-[16/5] w-full object-cover" />
    {/if}
    <div class="flex flex-col gap-3 p-4">
      <div class="flex items-start gap-2.5">
        {#if item.icon}
          <span class="text-2xl leading-none" aria-hidden="true">{item.icon}</span>
        {/if}
        <div class="min-w-0">
          <p class="text-sm font-semibold">{item.title}</p>
          <p class="ui:text-muted-foreground mt-0.5 text-xs leading-relaxed">{item.description}</p>
        </div>
      </div>

      {#if item.subPageTitles.length > 0}
        <div class="flex flex-col gap-1">
          <p class="ui:text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
            {$t('kb.templates.includes')}
          </p>
          <ul class="flex flex-col gap-0.5">
            {#each item.subPageTitles as subPageTitle (subPageTitle)}
              <li class="flex items-center gap-1.5 text-xs">
                <FileTextIcon size={12} class="ui:text-muted-foreground shrink-0" />
                <span class="truncate">{subPageTitle}</span>
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      <div class="flex flex-col gap-1">
        <p class="ui:text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
          {$t('kb.templates.preview')}
        </p>
        <div class="relative max-h-80 overflow-hidden rounded-md border px-3 py-2">
          <div class="template-preview prose max-w-none [zoom:0.55]">
            <SafeHtmlContent content={item.html} />
          </div>
          <div
            class="ui:from-background pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t to-transparent"
          ></div>
        </div>
      </div>
    </div>
  </div>

  <div class="flex shrink-0 flex-col gap-2 border-t px-4 py-2.5">
    {@render options?.()}
    {#if note}
      <p class="ui:text-muted-foreground text-xs">{note}</p>
    {/if}
    <div class="flex justify-end">
      <Button size="sm" {loading} {disabled} onclick={onUse}>{$t('kb.templates.use_template')}</Button>
    </div>
  </div>
</div>

<style>
  .template-preview :global(ul[data-type='taskList']) {
    list-style: none;
    padding-left: 0;
  }

  .template-preview :global(li[data-type='taskItem']) {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
  }

  .template-preview :global(li[data-type='taskItem']::before) {
    content: '';
    flex-shrink: 0;
    width: 0.9em;
    height: 0.9em;
    border: 1.5px solid currentColor;
    border-radius: 0.2em;
    opacity: 0.6;
    transform: translateY(0.1em);
  }

  .template-preview :global(li[data-type='taskItem'] p) {
    margin: 0;
  }
</style>
