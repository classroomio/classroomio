import type { Component } from 'svelte';

export interface AddBlockChoice {
  type: string;
  label: string;
  icon: Component<{ size?: number | string; class?: string }>;
  /** Marks a recently added block type with a New badge. */
  isNew?: boolean;
  /** One-line summary shown under the label in `AddBlock.Catalog`. */
  description?: string;
  /** Section heading the choice is listed under in `AddBlock.Catalog`. */
  group?: string;
  /** Shows a planned block type as a disabled tile with a Coming soon badge. */
  comingSoon?: boolean;
  /** Shows an upgrade icon, read out with this label. The choice stays selectable so the host can offer the upgrade. */
  upgradeLabel?: string;
  /** Key into the animated block previews; defaults to `type`. */
  scene?: string;
  /** What students see, shown under the animated preview in `AddBlock.Catalog`. */
  caption?: string;
}

export interface AddBlockShortcut {
  modifier: string;
  key: string;
}

export type AddBlockChoiceIcon = Component<{ size?: number | string; class?: string }>;
