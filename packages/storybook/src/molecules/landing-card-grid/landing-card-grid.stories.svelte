<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { LandingCardGrid } from '@cio/ui/custom/org-landing-page';
  import { FIELDS } from './fields';

  const { Story } = defineMeta({
    title: 'Molecules/Landing/LandingCardGrid',
    component: LandingCardGrid,
    parameters: { layout: 'fullscreen', controls: { include: FIELDS } },
    tags: ['autodocs']
  });
</script>

{#snippet cards(count)}
  {#each Array.from({ length: count }, (_, index) => index + 1) as cardNumber (cardNumber)}
    <div class="flex h-40 items-center justify-center rounded-xl border text-sm">Card {cardNumber}</div>
  {/each}
{/snippet}

{#snippet grid(count)}
  <div class="mx-auto max-w-[1320px] p-6">
    <LandingCardGrid {count}>
      {@render cards(count)}
    </LandingCardGrid>
  </div>
{/snippet}

<Story name="One card">
  {#snippet template()}
    {@render grid(1)}
  {/snippet}
</Story>

<Story name="Two cards">
  {#snippet template()}
    {@render grid(2)}
  {/snippet}
</Story>

<Story name="Three cards">
  {#snippet template()}
    {@render grid(3)}
  {/snippet}
</Story>

<Story name="Four cards">
  {#snippet template()}
    {@render grid(4)}
  {/snippet}
</Story>

<Story name="Two columns at most (horizontal cards)">
  {#snippet template()}
    <div class="mx-auto max-w-[1320px] p-6">
      <LandingCardGrid count={4} maxColumns={2}>
        {@render cards(4)}
      </LandingCardGrid>
    </div>
  {/snippet}
</Story>

<Story name="Narrow container">
  {#snippet template()}
    <div class="mx-auto max-w-[640px] p-6">
      <LandingCardGrid count={4}>
        {@render cards(4)}
      </LandingCardGrid>
    </div>
  {/snippet}
</Story>

<Story name="Custom gap">
  {#snippet template()}
    <div class="mx-auto max-w-[1320px] p-6">
      <LandingCardGrid count={4} gapClass="ui:gap-8">
        {@render cards(4)}
      </LandingCardGrid>
    </div>
  {/snippet}
</Story>
