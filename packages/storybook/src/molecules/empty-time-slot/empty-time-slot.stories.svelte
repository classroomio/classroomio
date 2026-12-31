<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { EmptyTimeSlot } from '@cio/ui/custom/empty-time-slot';
  import { FIELDS } from './fields';

  const { Story } = defineMeta({
    title: 'Molecules/EmptyTimeSlot',
    component: EmptyTimeSlot,
    parameters: {
      layout: 'centered',
      controls: {
        include: FIELDS
      }
    },
    args: {
      hint: 'No time was recorded for this question. Times show here for questions answered in new attempts.'
    },
    tags: ['autodocs']
  });
</script>

<Story name="Default" />

<Story
  name="LongHint"
  args={{
    hint: 'The median time shows here once 5 students have a recorded time in their best graded attempt. 2 so far.'
  }}
/>

<Story name="InlineWithText">
  {#snippet template(args)}
    <p class="flex items-center gap-1.5 text-xs">
      Most common wrong answer: 3/4 · Median time
      <EmptyTimeSlot {...args} class="ui:h-5 ui:w-9" />
    </p>
  {/snippet}
</Story>
