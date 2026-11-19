<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockHeader from '../primitives/block-header.svelte';
  import SiteButton from '../primitives/site-button.svelte';
  import SiteIcon from '../primitives/site-icon.svelte';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'pricing-table'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const plans = $derived(props.plans ?? []);
  const columnClass = $derived(
    plans.length <= 1
      ? 'ui:grid-cols-1'
      : plans.length === 2
        ? 'ui:grid-cols-1 ui:@[640px]:grid-cols-2'
        : plans.length === 3
          ? 'ui:grid-cols-1 ui:@[900px]:grid-cols-3'
          : 'ui:grid-cols-1 ui:@[640px]:grid-cols-2 ui:@[1100px]:grid-cols-4'
  );
</script>

<div class="ui:flex ui:flex-col ui:gap-10">
  <BlockHeader eyebrow={props.eyebrow} title={props.title} subtitle={props.subtitle} />

  {#if plans.length > 0}
    <ul class={cn('ui:m-0 ui:grid ui:list-none ui:items-stretch ui:gap-4 ui:p-0', columnClass)}>
      {#each plans as plan (plan.id)}
        <li
          class={cn(
            t.card,
            'ui:flex ui:flex-col ui:gap-6',
            plan.highlight && 'ui:border-[var(--landing-accent)] ui:ring-1 ui:ring-[var(--landing-accent)]'
          )}
        >
          <div>
            <div class="ui:flex ui:items-center ui:justify-between ui:gap-2">
              <h3 class={t.cardTitle}>{plan.name}</h3>
              {#if plan.highlight}
                <span class={cn(t.chip, 'ui:border-[var(--landing-accent)] ui:text-[var(--landing-accent)]')}
                  >{ctx.label('popular')}</span
                >
              {/if}
            </div>
            <p class="ui:m-0 ui:mt-3 ui:flex ui:items-baseline ui:gap-1">
              <span class={t.statValue}>{plan.price}</span>
              {#if plan.period}<span class={t.body}>{plan.period}</span>{/if}
            </p>
          </div>
          <ul class="ui:m-0 ui:flex ui:list-none ui:flex-1 ui:flex-col ui:gap-2.5 ui:p-0">
            {#each plan.features ?? [] as feature, index (index)}
              <li class="ui:flex ui:items-start ui:gap-2 ui:text-sm ui:text-[var(--landing-fg)]">
                <SiteIcon name="check" class="ui:mt-0.5 ui:size-4 ui:shrink-0 ui:text-[var(--landing-accent)]" />
                {feature}
              </li>
            {/each}
          </ul>
          {#if plan.button}<SiteButton button={plan.button} />{/if}
        </li>
      {/each}
    </ul>
  {:else if ctx.editing}
    <p class={t.body}>{ctx.label('placeholderText')}</p>
  {/if}
</div>
