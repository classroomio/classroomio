import type { ClusterGraphEdge, ClusterGraphNode, ClusterGraphPosition } from './types';

export const MIN_EDGE_WIDTH = 1.5;
export const MAX_EDGE_WIDTH = 7;

/**
 * Places nodes evenly on a circle centered in a `size` square, the first at the top. Two nodes sit side
 * by side and one sits in the middle.
 */
export function layoutCircle(nodes: ClusterGraphNode[], size: number, margin: number): ClusterGraphPosition[] {
  const center = size / 2;
  const radius = Math.max(0, center - margin);

  if (nodes.length === 1) return [{ id: nodes[0].id, x: center, y: center }];
  if (nodes.length === 2) {
    return [
      { id: nodes[0].id, x: center - radius, y: center },
      { id: nodes[1].id, x: center + radius, y: center }
    ];
  }

  return nodes.map((node, index) => {
    const angle = -Math.PI / 2 + (index / nodes.length) * Math.PI * 2;

    return { id: node.id, x: center + radius * Math.cos(angle), y: center + radius * Math.sin(angle) };
  });
}

/**
 * Line width of an edge, from MIN_EDGE_WIDTH for the lightest to MAX_EDGE_WIDTH for the heaviest.
 */
export function getEdgeWidth(edge: ClusterGraphEdge, edges: ClusterGraphEdge[]): number {
  const weights = edges.map((item) => item.weight);
  const max = Math.max(...weights);
  const min = Math.min(...weights);
  if (max === min) return (MIN_EDGE_WIDTH + MAX_EDGE_WIDTH) / 2;

  return MIN_EDGE_WIDTH + ((edge.weight - min) / (max - min)) * (MAX_EDGE_WIDTH - MIN_EDGE_WIDTH);
}

export function getInitials(label: string): string {
  const words = label.trim().split(/\s+/).filter(Boolean);
  const initials = words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}` : (words[0]?.slice(0, 2) ?? '');

  return initials.toUpperCase();
}
