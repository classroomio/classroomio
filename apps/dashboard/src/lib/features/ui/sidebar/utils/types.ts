import { classroomio } from '$lib/utils/services/api';

export type ListSwitcherCohortsRequest = typeof classroomio.cohort.$get;

export interface SidebarSwitcherEntry {
  id: string;
  title: string;
  isLocked?: boolean;
}

export interface SidebarSwitcherOption extends SidebarSwitcherEntry {
  href: string;
}

export interface SidebarSwitcherConfig {
  switchLabel: string;
  searchPlaceholder: string;
  footerLabel: string;
  footerHref: string;
  currentId: string;
  options: SidebarSwitcherOption[] | null;
  onOpen: () => void;
  onSearch?: (search: string) => void;
}
