<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { BlockStack } from '@cio/ui/custom/block-stack';
  import { FIELDS } from './fields';

  const { Story } = defineMeta({
    title: 'Molecules/BlockStack',
    component: BlockStack,
    parameters: {
      layout: 'centered',
      controls: {
        include: FIELDS
      }
    },
    tags: ['autodocs']
  });

  const workspaceBlocks = [
    { kind: 'WORKSPACE', label: 'Your academy', tone: 'primary' as const, width: 'lg' as const },
    { kind: 'FIRST OUTCOME', label: 'Onboard new customers', tone: 'muted' as const, width: 'full' as const },
    { kind: 'TEAM', label: '10-50 people', tone: 'muted' as const, width: 'md' as const },
    { kind: 'ROLE', label: 'Customer Education', tone: 'muted' as const, width: 'lg' as const },
    { kind: 'TODAY', label: 'Help docs', tone: 'muted' as const, width: 'sm' as const }
  ];

  const notchWorkspace = [
    { id: 'workspace', kind: 'WORKSPACE', label: 'Your academy', tone: 'empty' as const, width: 300 },
    { id: 'business', kind: 'YOUR BUSINESS', label: 'northbeam.io', tone: 'blue' as const, width: 340 },
    { id: 'outcome', kind: 'FIRST OUTCOME', label: 'Onboard new customers', tone: 'soft' as const, width: 300 },
    { id: 'team', kind: 'TEAM', label: '10-50 people', tone: 'sand' as const, width: 340 },
    { id: 'role', kind: 'ROLE', label: 'Choose a role', tone: 'empty' as const, width: 300 },
    { id: 'today', kind: 'TODAY', label: 'Choose one', tone: 'empty' as const, width: 340 }
  ];

  const notchCourses = [
    { id: 'c1', kind: 'COURSE', label: 'Getting Started with Northbeam', tone: 'sand' as const, width: 340 },
    { id: 'c2', kind: 'COURSE', label: 'Core Workflows, Step by Step', tone: 'tint' as const, width: 300 },
    { id: 'c3', kind: 'COURSE', label: 'Collaborating with Your Team', tone: 'sand' as const, width: 340 },
    { id: 'ws', kind: 'WORKSPACE', label: 'Northbeam Academy', tone: 'ink' as const, width: 280 }
  ];

  const notchCourseStates = [
    {
      id: 'c1',
      kind: 'COURSE',
      kindLabel: 'Course',
      label: 'Getting Started with Northbeam',
      status: 'Ready',
      tone: 'blue' as const,
      width: 340
    },
    {
      id: 'c2',
      kind: 'COURSE',
      kindLabel: 'Course',
      label: 'Core Workflows, Step by Step',
      status: 'Writing',
      tone: 'soft' as const,
      width: 300
    },
    {
      id: 'c3',
      kind: 'COURSE',
      kindLabel: 'Course',
      label: 'Collaborating with Your Team',
      status: 'Planned',
      tone: 'sand' as const,
      width: 340
    },
    {
      id: 'ws',
      kind: 'WORKSPACE',
      kindLabel: 'Workspace',
      label: 'Northbeam Academy',
      tone: 'ink' as const,
      width: 280
    }
  ];

  const placeholderBlocks = [
    { kind: 'WORKSPACE', label: 'Your academy', width: 'lg' as const },
    { kind: 'FIRST OUTCOME', label: 'Choose a first outcome', width: 'full' as const, placeholder: true },
    { kind: 'TEAM', label: 'Choose a size', width: 'md' as const, placeholder: true },
    { kind: 'ROLE', label: 'Choose a role', width: 'lg' as const, placeholder: true },
    { kind: 'TODAY', label: 'Choose one', width: 'sm' as const, placeholder: true }
  ];

  const notchPending = [0, 1, 2, 3].map((index) => ({
    id: `placeholder-${index}`,
    kind: 'COURSE',
    kindLabel: 'Course',
    label: 'Planning your courses',
    tone: 'empty' as const,
    placeholder: true,
    width: index % 2 === 0 ? 340 : 300
  }));

  const notchTones = [
    { kind: 'SAND', label: 'Sand', tone: 'sand' as const, width: 340 },
    { kind: 'TINT', label: 'Tint', tone: 'tint' as const, width: 300 },
    { kind: 'SOFT', label: 'Soft', tone: 'soft' as const, width: 340 },
    { kind: 'BLUE', label: 'Blue', tone: 'blue' as const, width: 300 },
    { kind: 'INK', label: 'Ink', tone: 'ink' as const, width: 340 },
    { kind: 'EMPTY', label: 'Empty', tone: 'empty' as const, width: 300 }
  ];

  const translatedBlocks = [
    {
      kind: 'COURSE',
      kindLabel: 'Cours',
      label: 'Bien démarrer',
      status: 'Prêt',
      tone: 'solid' as const,
      width: 'full' as const
    },
    { kind: 'COURSE', kindLabel: 'Cours', label: 'Flux principaux', status: 'Rédaction', width: 'lg' as const }
  ];
</script>

<Story name="WorkspacePreview" args={{ blocks: workspaceBlocks, ariaLabel: 'Your workspace, 5 of 5 blocks' }}>
  {#snippet template(args)}
    <div class="w-[360px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>

<Story name="WithPlaceholders" args={{ blocks: placeholderBlocks, ariaLabel: 'Your workspace, 1 of 5 blocks' }}>
  {#snippet template(args)}
    <div class="w-[360px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>

<Story name="Animated" args={{ blocks: workspaceBlocks, animate: true, ariaLabel: 'Blocks dropping into place' }}>
  {#snippet template(args)}
    <div class="w-[360px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="SolidTone"
  args={{
    blocks: [{ kind: 'COURSE', label: 'Getting Started with Acme', tone: 'solid', width: 'full' }],
    ariaLabel: 'One course block'
  }}
>
  {#snippet template(args)}
    <div class="w-[360px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="NotchPlaceholders"
  args={{ variant: 'notch', size: 'lg', blocks: notchWorkspace, ariaLabel: 'Your workspace, 3 of 6 blocks' }}
>
  {#snippet template(args)}
    <div class="w-[340px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="NotchSettle"
  args={{ variant: 'notch', size: 'lg', animate: 'settle', blocks: notchWorkspace, ariaLabel: 'Blocks settling' }}
>
  {#snippet template(args)}
    <div class="w-[340px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="NotchDrop"
  args={{ variant: 'notch', animate: 'drop', blocks: notchCourses, ariaLabel: 'Courses dropping into place' }}
>
  {#snippet template(args)}
    <div class="w-[340px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="NotchPending"
  args={{
    variant: 'notch',
    size: 'lg',
    animate: 'drop',
    blocks: notchPending,
    ariaLabel: 'Four courses still being planned'
  }}
>
  {#snippet template(args)}
    <div class="w-[340px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>

<Story name="NotchAllTones" args={{ variant: 'notch', blocks: notchTones, ariaLabel: 'Every notch tone' }}>
  {#snippet template(args)}
    <div class="w-[340px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>

<Story
  name="NotchWithLabelsAndStatus"
  args={{
    variant: 'notch',
    size: 'lg',
    blocks: notchCourseStates,
    ariaLabel: 'Courses with their state: one ready, one writing, one planned'
  }}
>
  {#snippet template(args)}
    <div class="w-[340px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>

<Story name="ListWithLabelsAndStatus" args={{ blocks: translatedBlocks, ariaLabel: 'Translated kinds and states' }}>
  {#snippet template(args)}
    <div class="w-[360px]">
      <BlockStack {...args} />
    </div>
  {/snippet}
</Story>
