<script lang="ts">
  import { cn } from '../../tools';
  import { getEdgeWidth, getInitials, layoutCircle } from './layout';
  import type { ClusterGraphEdge, ClusterGraphNode } from './types';

  interface Props {
    nodes: ClusterGraphNode[];
    edges: ClusterGraphEdge[];
    /** Accessible name of the graph. */
    label: string;
    activeId?: string | null;
    onSelect?: (node: ClusterGraphNode) => void;
    /** Show the edge labels; they get crowded past six nodes. */
    showEdgeLabels?: boolean;
    class?: string;
    testId?: string;
  }

  let {
    nodes,
    edges,
    label,
    activeId = null,
    onSelect,
    showEdgeLabels = nodes.length <= 6,
    class: className,
    testId
  }: Props = $props();

  const SIZE = 240;
  const NODE_RADIUS = 18;
  const MARGIN = NODE_RADIUS + 22;

  const positions = $derived(new Map(layoutCircle(nodes, SIZE, MARGIN).map((position) => [position.id, position])));
  const visibleEdges = $derived(
    edges.filter((edge) => positions.has(edge.source) && positions.has(edge.target) && edge.source !== edge.target)
  );

  function isConnectedToActive(edge: ClusterGraphEdge): boolean {
    return activeId !== null && (edge.source === activeId || edge.target === activeId);
  }

  function handleKeydown(event: KeyboardEvent, node: ClusterGraphNode) {
    if (event.key !== 'Enter' && event.key !== ' ') return;

    event.preventDefault();
    onSelect?.(node);
  }
</script>

<svg
  viewBox="0 0 {SIZE} {SIZE}"
  class={cn('ui:h-auto ui:w-full ui:max-w-60 ui:overflow-visible', className)}
  role="group"
  aria-label={label}
  data-testid={testId}
>
  {#each visibleEdges as edge (`${edge.source}-${edge.target}`)}
    {@const from = positions.get(edge.source)!}
    {@const to = positions.get(edge.target)!}
    <g class={isConnectedToActive(edge) ? 'ui:text-primary' : 'ui:text-muted-foreground'}>
      <line
        x1={from.x}
        y1={from.y}
        x2={to.x}
        y2={to.y}
        stroke="currentColor"
        stroke-opacity={isConnectedToActive(edge) ? 0.9 : 0.45}
        stroke-width={getEdgeWidth(edge, visibleEdges)}
        stroke-linecap="round"
      />
      {#if showEdgeLabels && edge.label}
        <text
          x={(from.x + to.x) / 2}
          y={(from.y + to.y) / 2 - 6}
          text-anchor="middle"
          class="ui:fill-foreground ui:text-[9px] ui:font-medium ui:tabular-nums"
          paint-order="stroke"
          stroke="var(--background)"
          stroke-width="3">{edge.label}</text
        >
      {/if}
    </g>
  {/each}

  {#each nodes as node (node.id)}
    {@const position = positions.get(node.id)!}
    {@const isActive = node.id === activeId}
    {#if onSelect}
      <g
        class="ui:cursor-pointer ui:outline-none"
        role="button"
        tabindex="0"
        aria-label={node.label}
        aria-pressed={isActive}
        onclick={() => onSelect(node)}
        onkeydown={(event) => handleKeydown(event, node)}
      >
        {@render nodeShape(node, position.x, position.y, isActive)}
      </g>
    {:else}
      <g>
        {@render nodeShape(node, position.x, position.y, isActive)}
      </g>
    {/if}
  {/each}

  {#snippet nodeShape(node: ClusterGraphNode, x: number, y: number, isActive: boolean)}
    <title>{node.label}</title>
    <circle
      cx={x}
      cy={y}
      r={NODE_RADIUS}
      class={isActive ? 'ui:fill-primary ui:stroke-primary' : 'ui:fill-background ui:stroke-primary/60'}
      stroke-width="2"
    />
    <text
      {x}
      y={y + 4}
      text-anchor="middle"
      class={cn('ui:text-[11px] ui:font-semibold', isActive ? 'ui:fill-primary-foreground' : 'ui:fill-foreground')}
      >{node.initials ?? getInitials(node.label)}</text
    >
  {/snippet}
</svg>
