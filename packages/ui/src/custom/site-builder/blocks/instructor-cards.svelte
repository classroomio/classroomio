<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import Avatar from '../primitives/avatar.svelte';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import BlockHeader from '../primitives/block-header.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props }: SiteBlockProps<'instructor-cards'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const instructors = $derived((ctx.dataFor(id).instructors ?? []).slice(0, props.limit ?? 3));
</script>

<div class="ui:flex ui:flex-col ui:gap-10">
  <BlockHeader eyebrow={props.eyebrow} title={props.title} />

  {#if instructors.length > 0}
    <ul
      class="ui:m-0 ui:grid ui:list-none ui:gap-4 ui:p-0 ui:grid-cols-1 ui:@[640px]:grid-cols-2 ui:@[1000px]:grid-cols-3"
    >
      {#each instructors as instructor (instructor.id)}
        <li class={cn(t.card, 'ui:flex ui:flex-col ui:gap-4')}>
          <Avatar src={instructor.avatar} name={instructor.name} class="ui:size-16" />
          <div>
            <h3 class={t.cardTitle}>{instructor.name}</h3>
            {#if instructor.role || instructor.company}
              <p class={cn(t.body, 'ui:m-0 ui:text-xs')}>
                {[instructor.role, instructor.company].filter(Boolean).join(' · ')}
              </p>
            {/if}
            {#if instructor.bio}<p class={t.cardText}>{instructor.bio}</p>{/if}
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <BlockEmpty message={ctx.label('emptyInstructors')} />
  {/if}
</div>
