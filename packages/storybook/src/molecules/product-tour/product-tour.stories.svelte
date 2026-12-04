<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { ProductTour, type ProductTourLabels, type ProductTourStep } from '@cio/ui/custom/product-tour';
  import ProductTourDemo from './product-tour-demo.svelte';
  import { FIELDS } from './fields';

  const labels: ProductTourLabels = {
    counter: (position, total) => `${position} of ${total}`,
    next: 'Next',
    back: 'Back',
    done: 'Done',
    skip: 'Skip tour',
    region: 'Product tour'
  };

  const steps: ProductTourStep[] = [
    {
      id: 'list',
      target: '[data-testid="story-tour-list"]',
      title: 'Explore your courses',
      body: 'Your starter courses live here. They stay as drafts until you publish them.'
    },
    {
      id: 'open',
      target: '[data-testid="story-tour-card"]',
      title: 'Open a course',
      body: 'Open the first course to see its lessons and edit them.',
      hint: 'Click the course to continue',
      advanceOnTargetClick: true
    },
    {
      id: 'missing',
      target: '[data-testid="story-tour-missing"]',
      title: 'Hidden step',
      body: 'This target is not on the page, so the step is skipped.'
    },
    {
      id: 'academy',
      target: '[data-testid="story-tour-academy"]',
      title: 'Preview your academy',
      body: 'Open your academy to see what learners see.'
    }
  ];

  const { Story } = defineMeta({
    title: 'Molecules/ProductTour',
    component: ProductTour,
    parameters: {
      layout: 'fullscreen',
      controls: {
        include: FIELDS
      }
    },
    argTypes: {
      onStepComplete: { control: false },
      onFinish: { control: false }
    },
    args: {
      steps,
      labels,
      open: true,
      completedStepIds: []
    },
    tags: ['autodocs']
  });
</script>

<Story name="FirstStep" args={{ completedStepIds: [] }}>
  {#snippet template(args)}
    <ProductTourDemo {...args} />
  {/snippet}
</Story>

<Story name="MiddleStepWithHiddenTarget" args={{ completedStepIds: ['list'] }}>
  {#snippet template(args)}
    <ProductTourDemo {...args} />
  {/snippet}
</Story>

<Story name="LastStep" args={{ completedStepIds: ['list', 'open'] }}>
  {#snippet template(args)}
    <ProductTourDemo {...args} />
  {/snippet}
</Story>

<Story name="Compact" parameters={{ viewport: { defaultViewport: 'mobile1' } }} args={{ completedStepIds: [] }}>
  {#snippet template(args)}
    <ProductTourDemo {...args} />
  {/snippet}
</Story>

<Story name="Closed" args={{ open: false }}>
  {#snippet template(args)}
    <ProductTourDemo {...args} />
  {/snippet}
</Story>
