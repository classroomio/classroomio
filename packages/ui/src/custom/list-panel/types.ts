import type { Component } from 'svelte';

export interface ListPanelItem {
  value: string;
  label: string;
  /** Not shown in the list; the panel can show it. */
  description?: string;
  icon?: Component;
}
