import type { Component } from 'svelte';

export interface ListPanelItem {
  value: string;
  label: string;
  /** Not shown in the list; the search matches it, and the panel can show it. */
  description?: string;
  icon?: Component;
  /** Extra terms the search matches besides the label and description. */
  keywords?: string[];
}
