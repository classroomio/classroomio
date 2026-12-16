<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { ClusterGraph } from '@cio/ui/custom/cluster-graph';

  import { FIELDS } from './fields';

  const PAIR = {
    nodes: [
      { id: 'a', label: 'Ada Lovelace' },
      { id: 'b', label: 'Grace Hopper' }
    ],
    edges: [{ source: 'a', target: 'b', weight: 210, label: '210' }]
  };

  const GROUP = {
    nodes: [
      { id: 'a', label: 'Ada Lovelace' },
      { id: 'b', label: 'Grace Hopper' },
      { id: 'c', label: 'Alan Turing' },
      { id: 'd', label: 'Katherine Johnson' }
    ],
    edges: [
      { source: 'a', target: 'b', weight: 210, label: '210' },
      { source: 'b', target: 'c', weight: 64, label: '64' },
      { source: 'a', target: 'c', weight: 40, label: '40' },
      { source: 'c', target: 'd', weight: 120, label: '120' }
    ]
  };

  const LARGE = {
    nodes: Array.from({ length: 10 }, (_, index) => ({ id: `s${index}`, label: `Student ${index + 1}` })),
    edges: Array.from({ length: 9 }, (_, index) => ({
      source: 's0',
      target: `s${index + 1}`,
      weight: 20 + index * 15,
      label: String(20 + index * 15)
    }))
  };

  const { Story } = defineMeta({
    title: 'Molecules/ClusterGraph',
    component: ClusterGraph,
    parameters: {
      layout: 'padded',
      controls: {
        include: FIELDS
      }
    },
    args: { ...GROUP, label: 'Students who share passages' },
    argTypes: {
      onSelect: { control: false }
    },
    tags: ['autodocs']
  });

  let activeId = $state<string | null>('b');
</script>

<Story name="Default" />

<Story name="Pair">
  {#snippet template()}
    <ClusterGraph {...PAIR} label="Two students who share passages" />
  {/snippet}
</Story>

<Story name="Interactive">
  {#snippet template()}
    <ClusterGraph
      {...GROUP}
      {activeId}
      label="Students who share passages"
      onSelect={(node) => (activeId = activeId === node.id ? null : node.id)}
    />
  {/snippet}
</Story>

<Story name="Large group">
  {#snippet template()}
    <ClusterGraph {...LARGE} label="Ten students who share passages" />
  {/snippet}
</Story>

<Story name="Without edge labels">
  {#snippet template()}
    <ClusterGraph {...GROUP} showEdgeLabels={false} label="Students who share passages" />
  {/snippet}
</Story>
