<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import * as Block from '@cio/ui/custom/block';
  import type { AccordionBlockItem, AccordionBlockLabels } from '@cio/ui/custom/block';
  import { FIELDS } from './fields';

  const LABELS: AccordionBlockLabels = {
    untitledItem: 'Untitled item',
    titlePlaceholder: 'Item title',
    bodyPlaceholder: 'Write what students see when they open this item…',
    addItem: 'Add item',
    removeItem: 'Remove item'
  };

  const ITEMS: AccordionBlockItem[] = [
    { id: 'what', title: 'What will I learn?', body: 'The main ideas of this lesson, and how to apply them.' },
    { id: 'before', title: 'What do I need before I start?', body: 'A notebook.\nAbout 20 minutes.' },
    { id: 'help', title: 'Where can I get help?', body: 'Ask a question in the comments under this lesson.' }
  ];

  const MANY_ITEMS: AccordionBlockItem[] = Array.from({ length: 20 }, (_, index) => ({
    id: `item-${index + 1}`,
    title: `Question ${index + 1}`,
    body: `Answer ${index + 1}`
  }));

  const LONG_ITEMS: AccordionBlockItem[] = [
    {
      id: 'long',
      title: 'How do customer requests move from the first conversation to the roadmap without anything being lost?',
      body: 'Every request is written down, grouped with similar ones and reviewed each week. '.repeat(8).trim()
    },
    { id: 'word', title: 'Averyveryveryverylongwordwithoutanyspaces'.repeat(4), body: '' }
  ];

  const { Story } = defineMeta({
    title: 'Blocks/AccordionBlock',
    component: Block.Accordion,
    args: {
      items: ITEMS,
      editable: false,
      maxItems: 20,
      labels: LABELS
    },
    parameters: {
      layout: 'padded',
      controls: {
        include: FIELDS
      }
    },
    argTypes: {
      content: { control: false },
      onTitleInput: { control: false },
      onBodyInput: { control: false },
      onAddItem: { control: false },
      onRemoveItem: { control: false }
    },
    tags: ['autodocs']
  });
</script>

<script lang="ts">
  let editItems = $state([...ITEMS]);
  let nextItemNumber = 1;

  function updateItem(itemId: string, changes: Partial<AccordionBlockItem>) {
    editItems = editItems.map((item) => (item.id === itemId ? { ...item, ...changes } : item));
  }

  function addItem() {
    editItems = [...editItems, { id: `new-${nextItemNumber}`, title: 'New item', body: '' }];
    nextItemNumber += 1;
  }
</script>

{#snippet sampleContent(itemId: string)}
  <div class="rounded-lg border border-dashed p-6 text-center text-sm text-gray-500">
    The image or video of “{itemId}”
  </div>
{/snippet}

<Story name="Learner">
  {#snippet template(args)}
    <div class="mx-auto w-full max-w-3xl">
      <Block.Accordion {...args} />
    </div>
  {/snippet}
</Story>

<Story name="LearnerWithMedia">
  {#snippet template(args)}
    <div class="mx-auto w-full max-w-3xl">
      <Block.Accordion {...args} content={sampleContent} />
    </div>
  {/snippet}
</Story>

<Story name="LearnerLongText">
  {#snippet template(args)}
    <div class="mx-auto w-full max-w-3xl">
      <Block.Accordion {...args} items={LONG_ITEMS} />
    </div>
  {/snippet}
</Story>

<Story name="LearnerUntitledItem">
  {#snippet template(args)}
    <div class="mx-auto w-full max-w-3xl">
      <Block.Accordion {...args} items={[{ id: 'empty', title: '', body: '' }, ...ITEMS.slice(1)]} />
    </div>
  {/snippet}
</Story>

<Story name="Edit">
  {#snippet template(args)}
    <div class="mx-auto w-full max-w-3xl">
      <Block.Accordion
        {...args}
        editable
        items={editItems}
        content={sampleContent}
        onTitleInput={(itemId, title) => updateItem(itemId, { title })}
        onBodyInput={(itemId, body) => updateItem(itemId, { body })}
        onAddItem={addItem}
        onRemoveItem={(itemId) => (editItems = editItems.filter((item) => item.id !== itemId))}
      />
    </div>
  {/snippet}
</Story>

<Story name="EditSingleItem">
  {#snippet template(args)}
    <div class="mx-auto w-full max-w-3xl">
      <Block.Accordion {...args} editable items={ITEMS.slice(0, 1)} />
    </div>
  {/snippet}
</Story>

<Story name="EditEmptyItem">
  {#snippet template(args)}
    <div class="mx-auto w-full max-w-3xl">
      <Block.Accordion {...args} editable items={[{ id: 'empty', title: '', body: '' }, ...ITEMS.slice(1)]} />
    </div>
  {/snippet}
</Story>

<Story name="EditAtMaximumItems">
  {#snippet template(args)}
    <div class="mx-auto w-full max-w-3xl">
      <Block.Accordion {...args} editable items={MANY_ITEMS} />
    </div>
  {/snippet}
</Story>

<Story name="Narrow">
  {#snippet template(args)}
    <div class="w-[360px]">
      <Block.Accordion {...args} editable content={sampleContent} />
    </div>
  {/snippet}
</Story>
