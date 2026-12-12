<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import Avatar from '../primitives/avatar.svelte';
  import BlockHeader from '../primitives/block-header.svelte';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'team'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const members = $derived(props.members ?? []);
</script>

<div class="ui:flex ui:flex-col ui:gap-10">
  <BlockHeader eyebrow={props.eyebrow} title={props.title} />

  {#if members.length > 0}
    <ul
      class="ui:m-0 ui:grid ui:list-none ui:gap-6 ui:p-0 ui:grid-cols-1 ui:@[560px]:grid-cols-2 ui:@[900px]:grid-cols-3 ui:@[1200px]:grid-cols-4"
    >
      {#each members as member (member.id)}
        <li class="ui:flex ui:flex-col ui:gap-3">
          <Avatar src={member.avatar?.url} name={member.name} class="ui:size-24" />
          <div>
            <h3 class={t.cardTitle}>{member.name}</h3>
            {#if member.role}<p class={cn(t.body, 'ui:m-0 ui:text-xs')}>{member.role}</p>{/if}
            {#if member.bio}<p class={t.cardText}>{member.bio}</p>{/if}
          </div>
        </li>
      {/each}
    </ul>
  {:else if ctx.editing}
    <p class={t.body}>{ctx.label('placeholderText')}</p>
  {/if}
</div>
