<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { DomainInput } from '@cio/ui/custom/domain-input';
  import { FIELDS } from './fields';

  const { Story } = defineMeta({
    title: 'Molecules/DomainInput',
    component: DomainInput,
    parameters: {
      layout: 'centered',
      controls: {
        include: FIELDS
      }
    },
    tags: ['autodocs']
  });
</script>

<Story name="Default" args={{ placeholder: 'example' }}>
  {#snippet template(args)}
    <div class="w-[400px]">
      <DomainInput {...args} />
    </div>
  {/snippet}
</Story>

<Story name="SuffixOnly" args={{ prefix: '', suffix: '.classroomio.com', placeholder: 'myschool' }}>
  {#snippet template(args)}
    <div class="w-[400px]">
      <DomainInput {...args} />
    </div>
  {/snippet}
</Story>

<Story name="Tray" args={{ variant: 'tray', prefix: '', suffix: '.classroomio.com', value: 'northbeam-academy' }}>
  {#snippet template(args)}
    <div class="w-[400px]">
      <DomainInput {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="TrayWithPrefix"
  args={{ variant: 'tray', prefix: 'https://', suffix: '.classroomio.com', placeholder: 'myschool' }}
>
  {#snippet template(args)}
    <div class="w-[400px]">
      <DomainInput {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="Disabled"
  args={{ variant: 'tray', prefix: '', suffix: '.classroomio.com', value: 'northbeam', disabled: true }}
>
  {#snippet template(args)}
    <div class="w-[400px]">
      <DomainInput {...args} />
    </div>
  {/snippet}
</Story>
