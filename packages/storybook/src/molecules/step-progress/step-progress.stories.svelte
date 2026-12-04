<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { StepProgress } from '@cio/ui/custom/step-progress';
  import { FIELDS } from './fields';

  const { Story } = defineMeta({
    title: 'Molecules/StepProgress',
    component: StepProgress,
    parameters: {
      layout: 'centered',
      controls: {
        include: FIELDS
      }
    },
    tags: ['autodocs']
  });
</script>

<Story
  name="FirstStep"
  args={{ current: 1, total: 6, stepText: 'Step 1 of 6', label: 'Account', ariaLabel: 'Onboarding progress' }}
>
  {#snippet template(args)}
    <div class="w-[560px]">
      <StepProgress {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="MiddleStep"
  args={{ current: 3, total: 6, stepText: 'Step 3 of 6', label: 'Your business', ariaLabel: 'Onboarding progress' }}
>
  {#snippet template(args)}
    <div class="w-[560px]">
      <StepProgress {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="LastStep"
  args={{ current: 6, total: 6, stepText: 'Step 6 of 6', label: 'Build', ariaLabel: 'Onboarding progress' }}
>
  {#snippet template(args)}
    <div class="w-[560px]">
      <StepProgress {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="WithoutBuilderStep"
  args={{ current: 5, total: 5, stepText: 'Step 5 of 5', label: 'Customise', ariaLabel: 'Onboarding progress' }}
>
  {#snippet template(args)}
    <div class="w-[560px]">
      <StepProgress {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="LabelHiddenOnMobile"
  parameters={{ viewport: { defaultViewport: 'mobile1' } }}
  args={{
    current: 2,
    total: 6,
    stepText: 'Step 2 of 6',
    label: 'Verify your email',
    ariaLabel: 'Onboarding progress',
    hideLabelOnMobile: true
  }}
>
  {#snippet template(args)}
    <div class="w-[320px]">
      <StepProgress {...args} />
    </div>
  {/snippet}
</Story>
