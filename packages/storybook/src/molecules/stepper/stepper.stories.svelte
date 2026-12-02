<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { Stepper } from '@cio/ui/custom/stepper';
  import { FIELDS } from './fields';

  const { Story } = defineMeta({
    title: 'Molecules/Stepper',
    component: Stepper,
    parameters: {
      layout: 'centered',
      controls: {
        include: FIELDS
      }
    },
    tags: ['autodocs'],
    args: {
      current: 2,
      total: 4,
      stepText: 'Step 2 of 4',
      label: 'Review content'
    }
  });
</script>

<Story name="In progress">
  {#snippet template(args)}
    <div class="w-[480px]">
      <Stepper {...args} />
    </div>
  {/snippet}
</Story>

<Story name="First step">
  {#snippet template()}
    <div class="w-[480px]">
      <Stepper current={1} total={4} stepText="Step 1 of 4" label="Choose courses" />
    </div>
  {/snippet}
</Story>

<Story name="Last step">
  {#snippet template()}
    <div class="w-[480px]">
      <Stepper current={4} total={4} stepText="Step 4 of 4" label="Confirm" />
    </div>
  {/snippet}
</Story>

<Story name="Two steps">
  {#snippet template()}
    <div class="w-[480px]">
      <Stepper current={1} total={2} stepText="Step 1 of 2" label="Your details" />
    </div>
  {/snippet}
</Story>
