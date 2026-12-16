export type ClusterGraphNode = {
  id: string;
  label: string;
  /** Short text inside the node, e.g. initials. */
  initials?: string;
};

export type ClusterGraphEdge = {
  source: string;
  target: string;
  /** Drives the line width, e.g. the words two submissions share. */
  weight: number;
  /** Text at the middle of the line, e.g. "120 words". */
  label?: string;
};

export type ClusterGraphPosition = { id: string; x: number; y: number };
