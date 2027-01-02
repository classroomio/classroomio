<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import SplitPickerPlayground from './split-picker-playground.svelte';

  const { Story } = defineMeta({
    title: 'Molecules/SplitPicker',
    component: SplitPickerPlayground,
    parameters: {
      layout: 'padded',
      docs: {
        description: {
          component:
            'Two-pane picker shell: search and a category nav on the left, content on the right. Used by the slide embed picker and the Knowledge Base template picker.'
        }
      }
    },
    tags: ['autodocs']
  });
</script>

<Story name="Default">
  {#snippet template()}
    <div class="ui:h-[480px] ui:w-full ui:max-w-4xl">
      <SplitPickerPlayground />
    </div>
  {/snippet}
</Story>
